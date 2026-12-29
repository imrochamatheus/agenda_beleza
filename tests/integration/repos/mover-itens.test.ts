import { beforeAll, describe, expect, it } from 'vitest';

import { emTransacao } from '@/server/repos/transacao';
import type { DestinoDoItem } from '@/server/repos/reserva-alteracao';
import { ehConflitoDeSobreposicao } from '@/server/reservas/erros-banco';
import { NaoEncontrado } from '@/server/tenant/erros';

import { AGORA, criarCenario, criarComItens, DIA, forcarStatus, itemDe, sp } from '../reservas/alteracao/apoio';
import type { Cenario } from '../reservas/alteracao/apoio';

// D-058 T-1: `moverItens` (dois comandos) contra as exclusions reais.
let c: Cenario;
beforeAll(async () => {
  c = await criarCenario();
});

const MIN = 60_000;
const destino = (itemId: string, profissionalId: string, hora: string, duracao: number): DestinoDoItem => {
  const inicio = sp(DIA, hora);
  const fim = new Date(inicio.getTime() + duracao * MIN);
  return { itemId, profissionalId, inicio, fim, ocupadoAte: fim };
};
const mover = (reservaId: string, ds: DestinoDoItem[], revisao = 1) =>
  emTransacao((r) => r.reservasAlteracao.moverItens(c.ctxSistema, reservaId, ds, { revisao, agora: AGORA }));

describe('moverItens (D-058)', () => {
  it('troca de lugar com o mesmo profissional; preço, duração e serviço ficam; encaixe vira false', async () => {
    const c = await criarCenario();
    const { id, itens } = await criarComItens(c, [{ hora: '10:00' }, { hora: '10:30', servicoId: c.B }]);
    const antes = await Promise.all(itens.map(itemDe));
    await emTransacao((r) =>
      r.reservasAlteracao.moverItens(c.ctxSistema, id, [destino(itens[0], c.ana, '10:45', 30), destino(itens[1], c.ana, '10:00', 45)], { revisao: 1, agora: AGORA }),
    );
    const depois = await Promise.all(itens.map(itemDe));
    expect(depois.map((i) => i.inicio)).toEqual([sp(DIA, '10:45'), sp(DIA, '10:00')]);
    for (const [k, i] of depois.entries()) {
      expect(i).toMatchObject({ status: 'confirmado', revisao: 1, encaixe: false, atualizadoEm: AGORA });
      expect([i.servicoId, i.precoCentavos, i.duracaoMin]).toEqual([antes[k].servicoId, antes[k].precoCentavos, antes[k].duracaoMin]);
    }
  });

  it('cruza posições antigas com outro profissional e não toca item cancelado de verdade', async () => {
    const c = await criarCenario();
    const { id, itens } = await criarComItens(c, [{ hora: '10:00' }, { hora: '11:00', servicoId: c.C }, { hora: '12:00', servicoId: c.B }]);
    await forcarStatus(id, itens[2], 'cancelado');
    const cancelado = await itemDe(itens[2]);
    await emTransacao((r) =>
      r.reservasAlteracao.moverItens(c.ctxSistema, id, [destino(itens[0], c.bia, '11:00', 30), destino(itens[1], c.ana, '10:00', 20)], { revisao: 1, agora: AGORA }),
    );
    expect((await itemDe(itens[0])).profissionalId).toBe(c.bia);
    expect((await itemDe(itens[1])).inicio).toEqual(sp(DIA, '10:00'));
    expect(await itemDe(itens[2])).toEqual(cancelado);
  });

  it('destino ocupado por outra reserva: 23P01 reconhecido e nada muda', async () => {
    const { id, itens } = await criarComItens(c, [{ hora: '14:00' }]);
    await criarComItens(c, [{ hora: '15:00' }]);
    const antes = await itemDe(itens[0]);
    const erro = await mover(id, [destino(itens[0], c.ana, '15:00', 30)]).catch((e: unknown) => e);
    expect(ehConflitoDeSobreposicao(erro)).toBe(true);
    expect(await itemDe(itens[0])).toEqual(antes);
  });

  it('contagem divergente (item cancelado na lista) desfaz tudo; lista vazia e ids malformados são recusados', async () => {
    const { id, itens } = await criarComItens(c, [{ hora: '16:00' }, { hora: '17:00', servicoId: c.B }]);
    await forcarStatus(id, itens[1], 'cancelado');
    const antes = await itemDe(itens[0]);
    await expect(mover(id, [destino(itens[0], c.ana, '16:30', 30), destino(itens[1], c.ana, '17:30', 45)])).rejects.toThrow('item não confirmado');
    expect(await itemDe(itens[0])).toEqual(antes);
    await expect(mover(id, [])).rejects.toBeInstanceOf(RangeError);
    await expect(mover(id, [destino('x', c.ana, '16:30', 30)])).rejects.toBeInstanceOf(NaoEncontrado);
  });
});
