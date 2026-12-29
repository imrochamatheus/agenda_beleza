import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { criarClienteFila } from '@/server/queue/client';
import { cancelarItem } from '@/server/reservas/cancelar';
import { cancelarTodos } from '@/server/reservas/cancelar-todos';
import { remarcarItem } from '@/server/reservas/remarcar';
import type { DependenciasAlteracao } from '@/server/reservas/tipos-alteracao';
import { criarReconciliarMensagens } from '@/worker/handlers/reconciliar-mensagens';
import type { ContextoJob } from '@/worker/handlers/tipos';

import { envDeTeste } from '../../../support/fila';
import { contarLinhas, inserirReservaDireta, instalarFalhaPorTrigger } from '../../../support/reservas';
import { conectar } from '../../../support/sql';

import { AGORA, criarCenario, criarComItens, db, DIA, filaEspia, mensagensDe, reservaDe, sp } from './apoio';
import type { Cenario } from './apoio';

// D-056: criar reserva não registra mensagem. As garantias que a criação provava (D-025 CA-4, CA-12, CA-23:
// tudo ou nada com a mensagem, fila só depois do commit, fila fora do ar) são provadas aqui, onde há mensagem.

let c: pg.Client;
beforeAll(async () => {
  c = await conectar();
});
afterAll(async () => {
  await c.end();
  vi.restoreAllMocks();
});
beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

type Alvo = { id: string; itens: string[] };
const OPERACOES = [
  ['remarcar', 'remarcacao', (ce: Cenario, a: Alvo, deps: DependenciasAlteracao) => remarcarItem(ce.ctxEquipe, { reservaId: a.id, itemId: a.itens[0], hora: '14:00' }, AGORA, deps)],
  ['cancelar item', 'cancelamento', (ce: Cenario, a: Alvo, deps: DependenciasAlteracao) => cancelarItem(ce.ctxEquipe, { reservaId: a.id, itemId: a.itens[0] }, AGORA, deps)],
  ['cancelar todos', 'cancelamento', (ce: Cenario, a: Alvo, deps: DependenciasAlteracao) => cancelarTodos(ce.ctxEquipe, { reservaId: a.id }, AGORA, deps)],
] as const;

const doisItens = async () => {
  const ce = await criarCenario();
  return { ce, alvo: await criarComItens(ce, [{ hora: '10:00' }, { servicoId: ce.B, hora: '11:00' }]) };
};
const ctxJob = (): ContextoJob => ({
  id: 'j',
  fila: 'reconciliar-mensagens',
  tentativa: 1,
  tentativasMaximas: 5,
  agendadoPara: new Date(),
  sinal: new AbortController().signal,
  log: vi.fn(),
});

describe.each(OPERACOES)('%s', (_nome, tipo, operar) => {
  it('a fila só é chamada depois do commit: na hora do job, outra conexão já vê a reserva alterada e a mensagem', async () => {
    const { ce, alvo } = await doisItens();
    const visto: { revisao: number; mensagens: number }[] = [];
    const enfileirar = vi.fn(async () => {
      visto.push({
        revisao: (await reservaDe(alvo.id)).revisao,
        mensagens: await db().mensagem.count({ where: { reservaId: alvo.id } }),
      });
      return { criado: true as const, id: 'job' };
    });
    expect((await operar(ce, alvo, { enfileirar })).resultado).toBe('atualizada');
    expect(visto).toEqual([{ revisao: 1, mensagens: 1 }]);
    const m = await db().mensagem.findFirstOrThrow({ where: { reservaId: alvo.id } });
    expect(enfileirar).toHaveBeenCalledWith('whatsapp-reserva', { mensagemId: m.id }, { chave: `${alvo.id}:${tipo}:1` });
  });

  it('CA-23: falha no INSERT de mensagem desfaz tudo e a fila não é tocada', async () => {
    const { ce, alvo } = await doisItens();
    const antes = [await contarLinhas(ce.s.salaoId), await reservaDe(alvo.id)];
    const fila = filaEspia();
    const remover = await instalarFalhaPorTrigger(c, 'mensagem');
    try {
      await expect(operar(ce, alvo, { enfileirar: fila.enfileirar })).rejects.toBeDefined();
    } finally {
      await remover();
    }
    expect([await contarLinhas(ce.s.salaoId), await reservaDe(alvo.id)]).toEqual(antes);
    expect(fila.total()).toBe(0);
  });

  it('CA-4: fila que falha não desfaz nada; a mensagem fica pendente e a reconciliação a enfileira', async () => {
    const { ce, alvo } = await doisItens();
    const enfileirar = vi.fn(async () => {
      throw new Error('fila fora do ar');
    });
    expect((await operar(ce, alvo, { enfileirar })).resultado).toBe('atualizada');
    expect(enfileirar).toHaveBeenCalledTimes(1);
    expect(await mensagensDe(alvo.id)).toEqual([expect.objectContaining({ tipo, revisao: 1, estado: 'pendente' })]);
    const m = await db().mensagem.findFirstOrThrow({ where: { reservaId: alvo.id } });
    const reenfileirar = vi.fn(async () => ({ criado: true as const, id: 'job' }));
    await criarReconciliarMensagens({ enfileirar: reenfileirar, agora: () => new Date(Date.now() + 10 * 60_000) }).processar({}, ctxJob());
    expect(reenfileirar).toHaveBeenCalledWith('whatsapp-reserva', { mensagemId: m.id }, { chave: `${alvo.id}:${tipo}:1` });
  });

  it('sem consentimento de mensagens: a operação conclui, a linha nasce nao_enviada e não há job', async () => {
    const ce = await criarCenario();
    const alvo = await criarComItens(ce, [{ hora: '10:00' }], { mensagens: false });
    const fila = filaEspia();
    expect((await operar(ce, alvo, { enfileirar: fila.enfileirar })).resultado).toBe('atualizada');
    expect((await mensagensDe(alvo.id)).map((m) => m.estado)).toEqual(['nao_enviada']);
    expect(fila.total()).toBe(0);
  });
});

it('CA-4: pg-boss sem conexão (cliente real da fila numa porta fechada): remarcada, mensagem pendente', async () => {
  const { ce, alvo } = await doisItens();
  const fila = criarClienteFila(envDeTeste({ DATABASE_URL: 'postgres://nada:nada@127.0.0.1:1/nada' }));
  try {
    const r = await remarcarItem(ce.ctxEquipe, { reservaId: alvo.id, itemId: alvo.itens[0], hora: '14:00' }, AGORA, { enfileirar: fila.enfileirar });
    expect(r.resultado).toBe('atualizada');
    expect((await mensagensDe(alvo.id)).map((m) => m.estado)).toEqual(['pendente']);
  } finally {
    await fila.encerrar();
  }
}, 30_000);

it('CA-12: remarcação recusada (horário ocupado) não registra mensagem nem enfileira', async () => {
  const { ce, alvo } = await doisItens();
  await inserirReservaDireta(ce, { inicio: sp(DIA, '14:00'), fim: sp(DIA, '14:30') });
  const fila = filaEspia();
  const r = await remarcarItem(ce.ctxEquipe, { reservaId: alvo.id, itemId: alvo.itens[0], hora: '14:00' }, AGORA, { enfileirar: fila.enfileirar });
  expect(r.resultado).toBe('horario_indisponivel');
  expect(await mensagensDe(alvo.id)).toEqual([]);
  expect(fila.total()).toBe(0);
});
