import { describe, expect, it } from 'vitest';

import { montarEmailReajuste } from './reajuste-email';

const DADOS = {
  para: 'dona@exemplo.com.br',
  nomeSalao: 'Studio Aurora',
  valorAtual: 1999,
  valorNovo: 3999,
  vigencia: new Date('2028-01-15T12:00:00Z'),
  fuso: 'America/Sao_Paulo',
  appUrl: 'https://app.exemplo.com.br',
};

describe('montarEmailReajuste (D-055 RN-11)', () => {
  it('diz o valor de hoje, o novo, a data, que nada precisa ser feito e onde cancelar', () => {
    const m = montarEmailReajuste(DADOS);
    expect(m.para).toBe(DADOS.para);
    expect(m.assunto).toBe('Sua assinatura do Plim terá um novo valor em 15/01/2028');
    const texto = m.texto.replace(/\u00a0/g, ' ');
    expect(texto).toContain('"Studio Aurora"');
    expect(texto).toContain('Hoje você paga: R$ 19,99 por mês');
    expect(texto).toContain('Novo valor: R$ 39,99 por mês');
    expect(texto).toContain('Começa a valer em: 15/01/2028');
    expect(texto).toContain('você não precisa fazer nada');
    expect(texto).toContain('https://app.exemplo.com.br/painel/assinatura');
    expect(texto).not.toMatch(/reajuste|vigência|\{|undefined/i);
  });

  it('mostra a data no fuso do salão', () => {
    const vigencia = new Date('2028-01-15T02:30:00Z');
    expect(montarEmailReajuste({ ...DADOS, vigencia }).texto).toContain('14/01/2028');
    expect(montarEmailReajuste({ ...DADOS, vigencia, fuso: 'UTC' }).texto).toContain('15/01/2028');
  });

  it('APP_URL inválida lança: nada é enviado nem gravado', () => {
    expect(() => montarEmailReajuste({ ...DADOS, appUrl: 'x' })).toThrow();
  });
});
