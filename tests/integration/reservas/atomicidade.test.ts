import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { criarReserva } from '@/server/reservas/criar-reserva';
import { obterPrisma } from '@/server/repos/db';

import {
  DIA,
  contarLinhas,
  criarCenarioReserva,
  entradaReserva,
  instalarFalhaPorTrigger,
  sp,
} from '../../support/reservas';
import type { TabelaDeFalha } from '../../support/reservas';
import { conectar, telefoneNovo } from '../../support/sql';

import { item, ocupar } from './apoio-itens';

// D-025 T-6c: CA-6, CA-20, CA-23 (tudo ou nada); D-050 T-5: N itens. CA-4 (fila fora do ar) passou para
// alteracao/fila-e-atomicidade.test.ts: desde a D-056 criar não registra nem enfileira mensagem.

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

const db = () => obterPrisma();
describe('CA-6: o nome da cliente existente só muda se a transação for confirmada', () => {
  it('23P01 depois do upsert: o nome continua "Ana" e atualizado_em não muda; nada órfão', async () => {
    const cen = await criarCenarioReserva();
    const telefone = telefoneNovo();
    const ana = await db().cliente.create({ data: { salaoId: cen.s.salaoId, nome: 'Ana', telefoneE164: telefone }, select: { id: true, atualizadoEm: true } });
    const antes = await contarLinhas(cen.s.salaoId);
    // Depois da revalidação e antes do upsert, outra reserva ocupa o horário: o INSERT falha com 23P01.
    const aposRevalidar = async () => {
      await ocupar(cen, { inicio: sp(DIA, '10:00'), fim: sp(DIA, '10:30') });
    };
    const r = await criarReserva(cen.ctxSistema, entradaReserva(cen, { cliente: { nome: 'Ana Souza', telefone, email: 'cliente.teste@exemplo.example' } }), { aposRevalidar });
    expect(r).toEqual({ resultado: 'horario_indisponivel', causa: '23P01', itens: [] });
    const depois = await db().cliente.findUniqueOrThrow({ where: { id: ana.id } });
    expect(depois.nome).toBe('Ana');
    expect(depois.atualizadoEm).toEqual(ana.atualizadoEm);
    // A reserva (com o seu item) e a cliente injetadas pelo gancho são as únicas novas; nenhum consentimento nem mensagem.
    const contagem = await contarLinhas(cen.s.salaoId);
    expect(contagem).toEqual({ ...antes, reserva: antes.reserva + 1, itens: antes.itens + 1, cliente: antes.cliente + 1 });
  });
});

describe('CA-20: antesDaReserva (ponto de extensão da E4.2)', () => {
  it('recusa: recusado com o motivo; chamada depois do upsert e antes do INSERT; nada persiste', async () => {
    const cen = await criarCenarioReserva();
    const antes = await contarLinhas(cen.s.salaoId);
    const visto: { clienteExiste: boolean; reservas: number; inicio: Date; clienteId: string }[] = [];
    const antesDaReserva = vi.fn(async (ctx, r, d: { clienteId: string; inicio: Date }) => {
      const cliente = await r.clientes.buscarPorId(ctx, d.clienteId);
      visto.push({
        clienteExiste: cliente.id === d.clienteId,
        reservas: (await r.reservas.listarPorPeriodo(ctx, { de: sp(DIA, '00:00'), ate: sp(DIA, '23:59') })).length,
        ...d,
      });
      return { permitido: false as const, motivo: 'limite' };
    });
    const r = await criarReserva(cen.ctxSistema, entradaReserva(cen), { antesDaReserva });
    expect(r).toEqual({ resultado: 'recusado', motivo: 'limite' });
    expect(visto).toHaveLength(1);
    expect(visto[0]).toMatchObject({ clienteExiste: true, reservas: 0, inicio: sp(DIA, '10:00') });
    expect(await contarLinhas(cen.s.salaoId)).toEqual(antes);
  });

  it('permite: a reserva é criada normalmente', async () => {
    const cen = await criarCenarioReserva();
    const r = await criarReserva(cen.ctxSistema, entradaReserva(cen), {
      antesDaReserva: async () => ({ permitido: true }),
    });
    expect(r.resultado).toBe('criada');
  });
});

describe('CA-23: falha forçada em cada etapa desfaz tudo', () => {
  const etapas: TabelaDeFalha[] = ['cliente', 'reserva', 'reserva_item', 'consentimento'];
  it.each(etapas)('falha no INSERT de %s: nada persiste', async (tabela) => {
    const cen = await criarCenarioReserva();
    const antes = await contarLinhas(cen.s.salaoId);
    const remover = await instalarFalhaPorTrigger(c, tabela);
    try {
      await expect(criarReserva(cen.ctxSistema, entradaReserva(cen))).rejects.toBeDefined();
    } finally {
      await remover();
    }
    expect(await contarLinhas(cen.s.salaoId)).toEqual(antes);
  });

  it('D-056: criar não grava mensagem, então uma falha no INSERT de mensagem não a impede (remarcar e cancelar: alteracao/fila-e-atomicidade.test.ts)', async () => {
    const cen = await criarCenarioReserva();
    const remover = await instalarFalhaPorTrigger(c, 'mensagem');
    try {
      expect((await criarReserva(cen.ctxSistema, entradaReserva(cen))).resultado).toBe('criada');
    } finally {
      await remover();
    }
    expect(await contarLinhas(cen.s.salaoId)).toMatchObject({ reserva: 1, mensagem: 0 });
  });

  it('falha lançada por antesDaReserva: nada persiste', async () => {
    const cen = await criarCenarioReserva();
    const antes = await contarLinhas(cen.s.salaoId);
    await expect(
      criarReserva(cen.ctxSistema, entradaReserva(cen), {
        antesDaReserva: async () => {
          throw new Error('falha do gancho');
        },
      }),
    ).rejects.toThrow('falha do gancho');
    expect(await contarLinhas(cen.s.salaoId)).toEqual(antes);
  });
});

describe('D-050 RN-11: com N itens, o antesDaReserva recebe o envelope e uma falha no INSERT dos itens desfaz tudo', () => {
  it('antesDaReserva recebe o início do PRIMEIRO item no tempo, não o do primeiro pedido', async () => {
    const cen = await criarCenarioReserva();
    const vistos: Date[] = [];
    const r = await criarReserva(
      cen.ctxSistema,
      entradaReserva(cen, { itens: [item(cen, sp(DIA, '14:00'), { servicoId: cen.B }), item(cen, sp(DIA, '10:00'))] }),
      {
        antesDaReserva: async (_ctx, _r, d) => {
          vistos.push(d.inicio);
          return { permitido: true };
        },
      },
    );
    expect(r.resultado).toBe('criada');
    expect(vistos).toEqual([sp(DIA, '10:00')]);
  });

  it('falha forçada no INSERT de reserva_item com 3 itens: nenhuma reserva, item, cliente, consentimento ou mensagem', async () => {
    const cen = await criarCenarioReserva({ jornada: [['00:00', '24:00']] });
    const C = (await db().servico.create({ data: { salaoId: cen.s.salaoId, nome: 'C', precoCentavos: 3000, duracaoMin: 15 }, select: { id: true } })).id;
    await db().servicoProfissional.create({ data: { salaoId: cen.s.salaoId, servicoId: C, profissionalId: cen.ana } });
    const antes = await contarLinhas(cen.s.salaoId);
    const remover = await instalarFalhaPorTrigger(c, 'reserva_item');
    try {
      await expect(
        criarReserva(
          cen.ctxSistema,
          entradaReserva(cen, { itens: [item(cen, sp(DIA, '10:00')), item(cen, sp(DIA, '11:00'), { servicoId: cen.B }), item(cen, sp(DIA, '15:00'), { servicoId: C })] }),
        ),
      ).rejects.toBeDefined();
    } finally {
      await remover();
    }
    expect(await contarLinhas(cen.s.salaoId)).toEqual(antes);
  });
});
