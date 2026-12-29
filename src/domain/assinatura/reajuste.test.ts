import { describe, expect, it } from 'vitest';

import { cobrancaPermiteAplicar, fimDaPromocao, inicioDoTeste, vigenciaDoAviso } from './reajuste';

const D = (s: string) => new Date(s);
const DIA = 86_400_000;
const mais = (d: Date, dias: number, ms = 0) => new Date(d.getTime() + dias * DIA + ms);

describe('fimDaPromocao', () => {
  it.each([
    ['2027-01-15T12:00:00Z', '2028-01-15T12:00:00.000Z'],
    ['2027-01-31T12:00:00Z', '2028-01-28T12:00:00.000Z'],
    ['2027-03-31T12:00:00Z', '2028-03-29T12:00:00.000Z'],
  ])('CA-11: teste até %s → 12 somas sucessivas = %s', (fim, f) => {
    expect(fimDaPromocao(D(fim), 12).toISOString()).toBe(f);
  });
});

describe('vigenciaDoAviso', () => {
  const FIM = D('2027-01-31T12:00:00Z');
  const F = D('2028-01-28T12:00:00Z');

  it('CA-12: antes de F − 35 dias ainda não avisa; a partir daí V = F', () => {
    expect(vigenciaDoAviso(FIM, 12, mais(F, -36))).toBeNull();
    expect(vigenciaDoAviso(FIM, 12, mais(F, -35, -1))).toBeNull();
    expect(vigenciaDoAviso(FIM, 12, mais(F, -35))).toEqual(F);
    expect(vigenciaDoAviso(FIM, 12, mais(F, -30))).toEqual(F);
  });

  it('CA-13: com menos de 30 dias, V é o primeiro aniversário seguinte a pelo menos 30 dias', () => {
    expect(vigenciaDoAviso(FIM, 12, mais(F, -30, 1))).toEqual(D('2028-02-28T12:00:00Z'));
    expect(vigenciaDoAviso(FIM, 12, mais(F, -29))).toEqual(D('2028-02-28T12:00:00Z'));
    // 08/03 + 30 dias = 07/04: 28/03 está perto demais.
    expect(vigenciaDoAviso(FIM, 12, mais(F, 40))).toEqual(D('2028-04-28T12:00:00Z'));
  });
});

describe('cobrancaPermiteAplicar', () => {
  const V = D('2028-01-28T12:00:00Z');
  it('RN-14: próxima cobrança em V (tolerância de 1 dia) ou depois; ausente ou anterior, não', () => {
    expect(cobrancaPermiteAplicar(V, V)).toBe(true);
    expect(cobrancaPermiteAplicar(mais(V, 31), V)).toBe(true);
    expect(cobrancaPermiteAplicar(mais(V, -1), V)).toBe(true);
    expect(cobrancaPermiteAplicar(mais(V, -1, -1), V)).toBe(false);
    expect(cobrancaPermiteAplicar(null, V)).toBe(false);
  });
});

describe('inicioDoTeste (RN-7)', () => {
  const AGORA = D('2027-03-05T12:00:00Z');
  const CRIADA = mais(AGORA, -10);
  it.each([
    ['sem primeira cobrança: a autorização', AGORA, null, AGORA],
    ['sem autorização nem cobrança: agora', null, null, AGORA],
    ['autorizada 10 dias depois de criada: 30 dias a partir de agora', CRIADA, mais(AGORA, 30), AGORA],
    ['simulado: cobrança = autorização + 30', CRIADA, mais(CRIADA, 30), CRIADA],
    ['piso: nunca encurta o teste', CRIADA, mais(CRIADA, 30, -1), CRIADA],
    ['piso: cobrança "hoje" é ignorada', AGORA, AGORA, AGORA],
    ['teto com 1 dia de tolerância', CRIADA, mais(AGORA, 31), mais(AGORA, 1)],
    ['acima do teto: a autorização', CRIADA, mais(AGORA, 31, 1), CRIADA],
    ['sem autorização, com cobrança em 30 dias e segundos', null, mais(AGORA, 30, 5000), mais(AGORA, 0, 5000)],
  ])('%s', (_caso, autorizada, proxima, esperado) => {
    expect(inicioDoTeste(autorizada, proxima, AGORA)).toEqual(esperado);
  });
});
