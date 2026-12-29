import { describe, expect, it } from 'vitest';

import { janelaDoLembrete, lembreteForaDoPrazo } from './prazo-lembrete';

const H = 3_600_000;
const AGORA = new Date('2031-03-10T12:00:00Z');
const mais = (ms: number) => new Date(AGORA.getTime() + ms);

describe('janelaDoLembrete (D-056 RN-2, RN-3)', () => {
  it('24 h: depois de 21 h e até 24 h; carência de 27 h', () => {
    expect(janelaDoLembrete(AGORA, 24 * H)).toEqual({ depoisDe: mais(21 * H), ate: mais(24 * H), carenciaMs: 27 * H });
  });

  it.each([1, 2, 3])('CA-3: com %d h a janela nunca começa antes de agora', (horas) => {
    expect(janelaDoLembrete(AGORA, horas * H)).toEqual({ depoisDe: AGORA, ate: mais(horas * H), carenciaMs: (horas + 3) * H });
  });
});

describe('lembreteForaDoPrazo (RN-7, RN-8)', () => {
  it('limites com 24 h: 21 h + 1 ms ainda vale; 21 h exatas não', () => {
    expect(lembreteForaDoPrazo(mais(21 * H + 1), AGORA, 24 * H)).toBe(false);
    expect(lembreteForaDoPrazo(mais(21 * H), AGORA, 24 * H)).toBe(true);
  });

  it('com 1 h, vale até o instante do início, exclusive', () => {
    expect(lembreteForaDoPrazo(mais(1), AGORA, H)).toBe(false);
    expect(lembreteForaDoPrazo(AGORA, AGORA, H)).toBe(true);
    expect(lembreteForaDoPrazo(mais(-1), AGORA, H)).toBe(true);
  });

  it('complemento da janela de criação (D-1): até `ate`, candidata ⇔ não fora do prazo, para toda antecedência', () => {
    for (let horas = 1; horas <= 72; horas += 1) {
      const a = horas * H;
      const j = janelaDoLembrete(AGORA, a);
      const pontos = [-H, -1, 0, 1, H, a - 3 * H - 1, a - 3 * H, a - 3 * H + 1, a - 1, a].filter((ms) => ms <= a);
      for (const ms of pontos) {
        const inicio = mais(ms);
        expect(inicio > j.depoisDe && inicio <= j.ate, `A=${horas} ms=${ms}`).toBe(!lembreteForaDoPrazo(inicio, AGORA, a));
      }
    }
  });
});
