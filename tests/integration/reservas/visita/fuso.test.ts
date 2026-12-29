import { beforeEach, describe, expect, it, vi } from 'vitest';

import { criarCenario, criarComItens, itemDe } from '../alteracao/apoio';

import { pedir } from './apoio';

// D-058 T-4: data local única e jornada no fuso do salão, qualquer que seja o fuso do processo.
beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

describe('fuso do salão', () => {
  it('perto da meia-noite UTC: 20:30 e 21:30 em São Paulo são o mesmo dia local, em datas UTC diferentes', async () => {
    const c = await criarCenario({ jornada: [['09:00', '23:00']] });
    const { id, itens: [a, b] } = await criarComItens(c, [{ hora: '10:00' }, { hora: '11:00', servicoId: c.B }]);
    expect(await pedir(c, id, [{ itemId: a, hora: '20:30' }, { itemId: b, hora: '21:30' }])).toMatchObject({ resultado: 'remarcada' });
    expect((await itemDe(a)).inicio.toISOString()).toBe('2026-12-01T23:30:00.000Z');
    expect((await itemDe(b)).inicio.toISOString()).toBe('2026-12-02T00:30:00.000Z');
  });
});
