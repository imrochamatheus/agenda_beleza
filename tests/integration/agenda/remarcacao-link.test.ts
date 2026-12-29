import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { consultarAgenda, lerReservaDaAgenda } from '@/server/agenda/consultar';
import { remarcarItem } from '@/server/reservas/remarcar';
import { NaoEncontrado } from '@/server/tenant/erros';

import { instalarContadorDeComandos } from '../../support/reservas';
import { AGORA, criarCenario, criarComItens, ctxProfissional, filaEspia, itemDe } from '../reservas/alteracao/apoio';
import type { Cenario } from '../reservas/alteracao/apoio';
import { pedir } from '../reservas/visita/apoio';

// D-058 CA-19: "Remarcado pelo link" na agenda e no detalhe, na mesma instrução das demais colunas.

afterAll(() => vi.restoreAllMocks());
beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

const marcas = async (ce: Cenario, ctx = ce.ctxEquipe) =>
  new Map((await consultarAgenda(ctx, { data: '2026-12-01' }, AGORA)).colunas.flatMap((x) => x.blocos).map((b) => [b.itemId, b.remarcadaPeloLinkEm]));
const deps = () => ({ enfileirar: filaEspia().enfileirar });

describe('CA-19', () => {
  it('aparece em todos os itens, guarda a última e continua depois de uma mudança da equipe; só a equipe não marca', async () => {
    const ce = await criarCenario();
    const { id, itens: [a, b] } = await criarComItens(ce, [{ hora: '10:00' }, { hora: '11:00', servicoId: ce.C, profissionalId: ce.bia }]);
    const daEquipe = await criarComItens(ce, [{ hora: '17:00' }]);
    await remarcarItem(ce.ctxEquipe, { reservaId: daEquipe.id, itemId: daEquipe.itens[0], hora: '18:00' }, AGORA, deps());
    expect([...(await marcas(ce)).values()]).toEqual([null, null, null]);

    await pedir(ce, id, [{ itemId: a, hora: '14:00' }, { itemId: b, hora: '11:00', prof: ce.bia }]);
    const depois = new Date(AGORA.getTime() + 60_000);
    await pedir(ce, id, [{ itemId: a, hora: '15:00' }, { itemId: b, hora: '11:00', prof: ce.bia }], { revisao: 1, agora: depois });
    await remarcarItem(ce.ctxEquipe, { reservaId: id, itemId: a, hora: '16:00' }, new Date(AGORA.getTime() + 120_000), deps());
    expect((await itemDe(a)).revisao).toBe(3);
    const m = await marcas(ce);
    expect([m.get(a), m.get(b), m.get(daEquipe.itens[0])]).toEqual([depois, depois, null]);
    expect((await lerReservaDaAgenda(ce.ctxEquipe, id, AGORA)).remarcadaPeloLinkEm).toEqual(depois);
    expect((await lerReservaDaAgenda(ce.ctxEquipe, daEquipe.id, AGORA)).remarcadaPeloLinkEm).toBeNull();
  });

  it('o profissional só vê a marca nas reservas que já via; outro salão não vê', async () => {
    const ce = await criarCenario();
    const { id, itens: [a, b] } = await criarComItens(ce, [{ hora: '10:00' }, { hora: '11:00', servicoId: ce.C, profissionalId: ce.bia }]);
    const daBia = await criarComItens(ce, [{ hora: '13:00', profissionalId: ce.bia }]);
    await pedir(ce, id, [{ itemId: a, hora: '14:00' }, { itemId: b, hora: '11:00', prof: ce.bia }]);
    await pedir(ce, daBia.id, [{ itemId: daBia.itens[0], hora: '16:00', prof: ce.bia }]);
    const ana = ctxProfissional(ce);
    expect([...(await marcas(ce, ana)).entries()]).toEqual([[a, AGORA]]);
    await expect(lerReservaDaAgenda(ana, daBia.id, AGORA)).rejects.toBeInstanceOf(NaoEncontrado);
    const outro = await criarCenario();
    await expect(lerReservaDaAgenda(outro.ctxEquipe, id, AGORA)).rejects.toBeInstanceOf(NaoEncontrado);
  });

  it('continuam 6 instruções na agenda', async () => {
    const ce = await criarCenario();
    const { id, itens: [a] } = await criarComItens(ce, [{ hora: '10:00' }]);
    await pedir(ce, id, [{ itemId: a, hora: '14:00' }]);
    const contador = instalarContadorDeComandos();
    try {
      await marcas(ce);
      expect(contador.contar()).toBe(6);
    } finally {
      await contador.encerrar();
    }
  });
});
