import { describe, expect, it } from 'vitest';

import { PRECO_MENSAL_CENTAVOS } from '@/config/plano';
import type { ValorContratado } from '@/domain/assinatura';

import { descreverPlano, textoDaOferta } from './plano-texto';

// D-055 RN-19/CA-26: o valor mostrado em cada situação. Os valores literais são o que o gestor lê.
const SP = 'America/Sao_Paulo';
const D = (s: string) => new Date(s);
const NA_PROMOCAO = D('2027-02-28T12:00:00Z');
const DEPOIS_DA_PROMOCAO = D('2027-03-01T03:00:00Z');
// 02:30 UTC de 16/01 = 23:30 de 15/01 em São Paulo.
const V = D('2028-01-16T02:30:00Z');
const PROMO: ValorContratado = {
  valorCentavos: 1999,
  promocao: { valorCentavos: 1999, meses: 12 },
  reajuste: null,
  testeFimEm: D('2027-01-16T02:30:00Z'),
};
const AVISADO: ValorContratado = { ...PROMO, reajuste: { valorCentavos: 3999, em: V } };
const APLICADO: ValorContratado = { ...AVISADO, valorCentavos: 3999 };
const CHEIO: ValorContratado = { ...PROMO, valorCentavos: 3999, promocao: null };
const OFERTA = 'R$ 19,99/mês por 12 meses, depois R$ 39,99/mês';

/** O texto com espaços comuns (formatarMoeda usa espaço sem quebra). */
const ler = (...a: Parameters<typeof descreverPlano>) => descreverPlano(...a).replaceAll('\u00a0', ' ');

describe('textoDaOferta', () => {
  it('com e sem promoção', () => {
    expect(textoDaOferta({ valorCentavos: 1999, mesesPromocao: 12 }).replaceAll('\u00a0', ' ')).toBe(OFERTA);
    expect(textoDaOferta({ valorCentavos: 3999, mesesPromocao: null }).replaceAll('\u00a0', ' ')).toBe('R$ 39,99/mês');
  });
});

describe('descreverPlano', () => {
  it.each(['sem_assinatura', 'pendente', 'encerrada'] as const)('%s: a oferta de agora, não o que a linha tem', (estado) => {
    expect(ler(estado, CHEIO, SP, NA_PROMOCAO)).toBe(OFERTA);
    expect(ler(estado, PROMO, SP, DEPOIS_DA_PROMOCAO)).toBe('R$ 39,99/mês');
    expect(ler(estado, null, SP, NA_PROMOCAO)).toBe(OFERTA);
  });

  it.each(['em_teste', 'ativa', 'em_carencia', 'suspensa'] as const)('%s: cada situação do valor contratado', (estado) => {
    const antes = D('2027-06-01T00:00:00Z');
    expect(ler(estado, PROMO, SP, antes)).toBe('R$ 19,99/mês até 15/01/2028, depois R$ 39,99/mês');
    const avisado = 'R$ 19,99/mês. A partir de 15/01/2028, passa a R$ 39,99/mês.';
    expect(ler(estado, AVISADO, SP, new Date(V.getTime() - 1))).toBe(avisado);
    expect(ler(estado, APLICADO, SP, new Date(V.getTime() - 1))).toBe(avisado);
    expect(ler(estado, AVISADO, SP, V)).toBe('R$ 19,99/mês. O novo valor, de R$ 39,99/mês, vale nas próximas cobranças.');
    expect(ler(estado, APLICADO, SP, V)).toBe('R$ 39,99/mês');
    expect(ler(estado, CHEIO, SP, antes)).toBe('R$ 39,99/mês');
    expect(ler(estado, { ...CHEIO, valorCentavos: 7900 }, SP, antes)).toBe('R$ 79,00/mês');
  });

  it('as datas saem no fuso do salão', () => {
    expect(ler('ativa', PROMO, 'UTC', NA_PROMOCAO)).toContain('até 16/01/2028,');
    expect(ler('ativa', AVISADO, 'UTC', NA_PROMOCAO)).toContain('A partir de 16/01/2028,');
  });

  it('promoção vencida sem aviso não diz "até" uma data passada', () => {
    expect(ler('suspensa', PROMO, SP, V)).toBe(
      'R$ 19,99/mês. Quando for mudar para R$ 39,99/mês, avisaremos com 30 dias de antecedência.',
    );
  });

  it('sem o fim do teste (defensivo), diz a duração em vez da data', () => {
    expect(ler('em_teste', { ...PROMO, testeFimEm: null }, SP, NA_PROMOCAO)).toBe(OFERTA);
  });

  it('cancelada: só o valor contratado, sem falar do próximo', () => {
    expect(ler('cancelada', PROMO, SP, NA_PROMOCAO)).toBe('R$ 19,99/mês');
    expect(ler('cancelada', AVISADO, SP, NA_PROMOCAO)).toBe('R$ 19,99/mês');
    expect(ler('cancelada', APLICADO, SP, NA_PROMOCAO)).toBe('R$ 19,99/mês');
    expect(ler('cancelada', AVISADO, SP, V)).toBe('R$ 19,99/mês');
    expect(ler('cancelada', APLICADO, SP, V)).toBe('R$ 39,99/mês');
    expect(ler('cancelada', CHEIO, SP, V)).toBe('R$ 39,99/mês');
  });

  it('se o preço atual não passa do promocional, não anuncia aumento', () => {
    const caro = { ...PROMO, valorCentavos: 5000, promocao: { valorCentavos: 5000, meses: 12 } };
    expect(PRECO_MENSAL_CENTAVOS).toBeLessThan(5000);
    expect(ler('ativa', caro, SP, NA_PROMOCAO)).toBe('R$ 50,00/mês');
  });
});
