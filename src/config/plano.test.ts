import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { DIAS_AVISO_REAJUSTE, DIAS_TESTE, ofertaVigente, PRECO_MENSAL_CENTAVOS, PROMOCAO, promocaoVigente } from './plano';

describe('src/config/plano.ts (CA-7)', () => {
  it('CA-7: expõe o preço de 3999 centavos e 30 dias de teste', () => {
    expect(PRECO_MENSAL_CENTAVOS).toBe(3999);
    expect(DIAS_TESTE).toBe(30);
  });

  it('R4: a promoção vale até o fim de 28/02/2027 em Brasília', () => {
    expect(PROMOCAO).toEqual({ precoMensalCentavos: 1999, meses: 12, ultimoDia: '2027-02-28' });
    expect(promocaoVigente(new Date('2026-12-29T12:00:00Z'))).toBe(true);
    expect(promocaoVigente(new Date('2027-03-01T02:59:59.999Z'))).toBe(true);
    expect(promocaoVigente(new Date('2027-03-01T03:00:00Z'))).toBe(false);
  });

  it('CA-1 (D-055): a oferta é promocional até 28/02/2027 23:59:59.999 em São Paulo e cheia no instante seguinte', () => {
    expect(ofertaVigente(new Date('2027-02-28T23:59:59.999-03:00'))).toEqual({ valorCentavos: 1999, mesesPromocao: 12 });
    expect(ofertaVigente(new Date('2027-03-01T00:00:00.000-03:00'))).toEqual({ valorCentavos: 3999, mesesPromocao: null });
    expect(DIAS_AVISO_REAJUSTE).toBe(30);
  });

  it('CA-7: não importa nada (usável em componente cliente)', () => {
    const fonte = readFileSync(fileURLToPath(new URL('./plano.ts', import.meta.url)), 'utf8');
    expect(fonte).not.toMatch(/^\s*import\s/m);
    expect(fonte).not.toMatch(/\brequire\(/);
  });
});
