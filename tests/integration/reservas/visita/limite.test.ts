import { beforeEach, describe, expect, it, vi } from 'vitest';

import { limparJanelasExpiradas } from '@/server/protecao/limpeza';
import { remarcarItem } from '@/server/reservas/remarcar';

import { AGORA, criarCenario, criarComItens, filaEspia } from '../alteracao/apoio';

import { linhasDe, pedir } from './apoio';

// D-058 T-4: CA-16 (RN-17). A cota é contada na tabela própria, sob a trava da reserva.
beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

describe('CA-16: 5 remarcações por dia civil', () => {
  it('a 6ª é recusada mesmo depois da limpeza; repetir a 5ª ainda é sucesso; no dia seguinte volta; a equipe não conta', async () => {
    const c = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }]);
    const equipe = await remarcarItem(c.ctxEquipe, { reservaId: id, itemId: a, hora: '10:30' }, AGORA, { enfileirar: filaEspia().enfileirar });
    expect(equipe.resultado).toBe('atualizada');
    for (let k = 1; k <= 5; k++) {
      expect(await pedir(c, id, [{ itemId: a, hora: `1${k}:00` }], { revisao: k }), `volta ${k}`).toMatchObject({ resultado: 'remarcada', revisao: k + 1 });
    }
    await limparJanelasExpiradas(new Date(AGORA.getTime() + 6 * 3_600_000));
    expect(await pedir(c, id, [{ itemId: a, hora: '16:00' }], { revisao: 6 })).toEqual({ resultado: 'so_consulta', causa: 'limite_diario' });
    expect(await pedir(c, id, [{ itemId: a, hora: '15:00' }], { revisao: 5 })).toEqual({ resultado: 'repetida' });
    expect(await linhasDe(id)).toHaveLength(5);
    // 21/11/2026 02:59Z ainda é dia 20 no salão; 03:00Z já é dia 21.
    expect(await pedir(c, id, [{ itemId: a, hora: '16:00' }], { revisao: 6, agora: new Date('2026-11-21T02:59:00Z') })).toMatchObject({ causa: 'limite_diario' });
    expect(await pedir(c, id, [{ itemId: a, hora: '16:00' }], { revisao: 6, agora: new Date('2026-11-21T03:00:00Z') })).toMatchObject({ resultado: 'remarcada' });
  });
});
