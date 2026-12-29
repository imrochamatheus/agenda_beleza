import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { anonimizarCliente } from '@/server/clientes/anonimizar';
import { cancelarItem } from '@/server/reservas/cancelar';
import { criarReserva } from '@/server/reservas/criar-reserva';
import { marcarStatusDoItem } from '@/server/reservas/marcar-status';
import { remarcarItem } from '@/server/reservas/remarcar';

import { entradaReserva, esperarTrava } from '../../../support/reservas';
import { conectar } from '../../../support/sql';
import { AGORA, conferirDerivados, criarCenario, criarComItens, db, DIA, filaEspia, itemDe, mensagensDe, reservaDe, sp } from '../alteracao/apoio';
import type { Cenario } from '../alteracao/apoio';

import { linhasDe, pedir } from './apoio';

// D-058 T-4: CA-13, CA-15 (dba.md 3.1: inclusive contra marcar status no destino) e a ordem de travas. Laço ×10
// no CLAUDE.md. Um 40P01 rejeitaria a promessa: `Promise.all` já o denuncia.

let trava: pg.Client;
let sonda: pg.Client;
let espiao: pg.Client;
beforeAll(async () => {
  [trava, sonda, espiao] = [await conectar(), await conectar(), await conectar()];
});
afterAll(async () => {
  await Promise.all([trava.end(), sonda.end(), espiao.end()]);
  vi.restoreAllMocks();
});
beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

const VOLTAS = 10;
const deps = () => ({ enfileirar: filaEspia().enfileirar });
const dia = (i: number) => ({ ano: 2026, mes: 12, dia: 2 + i });

/** Nenhum par de itens ativos do salão se cruza para o mesmo profissional, por SQL independente. */
async function semSobreposicao(c: Cenario): Promise<void> {
  const { rows } = await espiao.query(
    `SELECT 1 FROM reserva_item a JOIN reserva_item b ON a.salao_id = b.salao_id AND a.profissional_id = b.profissional_id AND a.id < b.id
      WHERE a.salao_id = $1 AND a.status <> 'cancelado' AND b.status <> 'cancelado' AND a.inicio < b.ocupado_ate AND b.inicio < a.ocupado_ate`,
    [c.s.salaoId],
  );
  expect(rows).toEqual([]);
  await conferirDerivados({ salaoId: c.s.salaoId });
}

describe('CA-13: o mesmo formulário 10 vezes ao mesmo tempo', () => {
  it('1 alteração, 1 mensagem, 1 job de e-mail e 1 uso da cota; os demais são `repetida`', async () => {
    const c = await criarCenario();
    const { id, itens: [a, b] } = await criarComItens(c, [{ hora: '10:00' }, { hora: '11:00', servicoId: c.C, profissionalId: c.bia }]);
    const fila = filaEspia();
    const rs = await Promise.all(
      Array.from({ length: 10 }, () => pedir(c, id, [{ itemId: a, hora: '15:00' }, { itemId: b, hora: '16:00', prof: c.bia }], { deps: { enfileirar: fila.enfileirar } })),
    );
    expect(rs.map((r) => r.resultado).sort()).toEqual(['remarcada', ...Array(9).fill('repetida')]);
    const linhas = await linhasDe(id);
    expect(linhas).toHaveLength(1);
    expect(fila.chaves()).toEqual([`${id}:remarcacao:1`, linhas[0].id]);
    expect((await mensagensDe(id)).filter((m) => m.tipo === 'remarcacao')).toHaveLength(1);
    expect((await reservaDe(id)).revisao).toBe(1);
    await semSobreposicao(c);
  });
});

describe('CA-15: disputas, 10 voltas cada', () => {
  it('link × nova reserva no mesmo horário: só um fica com ele', async () => {
    const c = await criarCenario();
    for (let i = 0; i < VOLTAS; i++) {
      const data = dia(i);
      const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00', data }]);
      const [r, n] = await Promise.all([
        pedir(c, id, [{ itemId: a, hora: '15:00', data }]),
        criarReserva(c.ctxSistema, entradaReserva(c, { itens: [{ servicoId: c.A, profissionalId: c.ana, inicio: sp(data, '15:00') }] }), deps()),
      ]);
      expect([r.resultado === 'remarcada', n.resultado === 'criada'].filter(Boolean), `volta ${i}`).toHaveLength(1);
      expect([r.resultado, n.resultado]).toContain('horario_indisponivel');
    }
    await semSobreposicao(c);
  });

  it('link × remarcação da equipe na mesma reserva: a segunda vê a primeira', async () => {
    const c = await criarCenario();
    for (let i = 0; i < VOLTAS; i++) {
      const data = dia(i);
      const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00', data }]);
      const [r, e] = await Promise.all([
        pedir(c, id, [{ itemId: a, hora: '15:00', data }]),
        remarcarItem(c.ctxEquipe, { reservaId: id, itemId: a, hora: '16:00' }, AGORA, deps()),
      ]);
      expect(e.resultado).toBe('atualizada');
      expect(['remarcada', 'mudou'], `volta ${i}`).toContain(r.resultado);
      expect((await reservaDe(id)).revisao).toBe(r.resultado === 'remarcada' ? 2 : 1);
      expect((await itemDe(a)).inicio).toEqual(sp(data, '16:00'));
    }
    await semSobreposicao(c);
  });

  it('link × cancelamento: termina cancelada nos dois casos', async () => {
    const c = await criarCenario();
    for (let i = 0; i < VOLTAS; i++) {
      const data = dia(i);
      const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00', data }]);
      const [r, k] = await Promise.all([
        pedir(c, id, [{ itemId: a, hora: '15:00', data }]),
        cancelarItem(c.ctxEquipe, { reservaId: id, itemId: a }, AGORA, deps()),
      ]);
      expect(k.resultado).toBe('atualizada');
      expect(['remarcada', 'invalido'], `volta ${i}`).toContain(r.resultado);
      expect((await reservaDe(id)).status).toBe('cancelado');
    }
    await semSobreposicao(c);
  });

  it('link × anonimização: nenhuma mensagem pendente e nenhum telefone sobra', async () => {
    const c = await criarCenario();
    for (let i = 0; i < VOLTAS; i++) {
      const data = dia(i);
      const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00', data }]);
      const { clienteId } = await reservaDe(id);
      const [r, x] = await Promise.all([pedir(c, id, [{ itemId: a, hora: '15:00', data }]), anonimizarCliente(c.ctxEquipe, { clienteId }, AGORA)]);
      expect(x).toMatchObject({ resultado: 'anonimizada' });
      expect(['remarcada', 'invalido'], `volta ${i}`).toContain(r.resultado);
      expect(await db().mensagem.count({ where: { reservaId: id, OR: [{ estado: 'pendente' }, { destinatarioE164: { not: null } }] } })).toBe(0);
    }
    await semSobreposicao(c);
  });

  it('duas visitas que trocam de lugar entre si, com profissionais cruzados: sem impasse', async () => {
    const c = await criarCenario();
    for (let i = 0; i < VOLTAS; i++) {
      const data = dia(i);
      const v1 = await criarComItens(c, [{ hora: '10:00', data }, { hora: '11:00', servicoId: c.C, profissionalId: c.bia, data }]);
      const v2 = await criarComItens(c, [{ hora: '14:00', data, profissionalId: c.bia }, { hora: '15:00', servicoId: c.C, data }]);
      const rs = await Promise.all([
        pedir(c, v1.id, [{ itemId: v1.itens[0], hora: '14:00', data, prof: c.bia }, { itemId: v1.itens[1], hora: '15:00', data }]),
        pedir(c, v2.id, [{ itemId: v2.itens[0], hora: '10:00', data }, { itemId: v2.itens[1], hora: '11:00', data, prof: c.bia }]),
      ]);
      // Quem chega primeiro ainda vê o lugar ocupado e é recusado; a segunda pode achar o lugar tomado também.
      expect(rs.map((r) => r.resultado), `volta ${i}`).toEqual(['horario_indisponivel', 'horario_indisponivel']);
    }
    await semSobreposicao(c);
  });

  it('dba.md 3.1: link × marcar status do item que está no destino: sempre recusado, sem 40P01', async () => {
    const c = await criarCenario();
    for (let i = 0; i < VOLTAS; i++) {
      const data = dia(i);
      const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00', data }]);
      const outra = await criarComItens(c, [{ hora: '15:00', data }]);
      const [r, ...ms] = await Promise.all([
        pedir(c, id, [{ itemId: a, hora: '15:00', data }]),
        marcarStatusDoItem(c.ctxEquipe, { reservaId: outra.id, itemId: outra.itens[0], destino: 'concluido' }, sp(data, '16:00'), deps()),
        marcarStatusDoItem(c.ctxEquipe, { reservaId: outra.id, itemId: outra.itens[0], destino: 'nao_compareceu' }, sp(data, '16:00'), deps()),
      ]);
      expect(r, `volta ${i}`).toEqual({ resultado: 'horario_indisponivel', causa: 'revalidacao' });
      expect(ms.map((m) => m.resultado)).toEqual(['atualizada', 'atualizada']);
    }
    await semSobreposicao(c);
  });
});

describe('ordem de travas (pg_stat_activity, NOWAIT)', () => {
  async function livre(tabela: 'profissional' | 'servico' | 'reserva' | 'cliente', id: string): Promise<boolean> {
    await sonda.query('BEGIN');
    try {
      await sonda.query(`SELECT 1 FROM ${tabela} WHERE id = $1 FOR UPDATE NOWAIT`, [id]);
      return true;
    } catch (e) {
      if ((e as { code?: string }).code === '55P03') return false;
      throw e;
    } finally {
      await sonda.query('ROLLBACK');
    }
  }

  async function comTrava(sql: string, id: string, fn: () => Promise<void>): Promise<void> {
    await trava.query('BEGIN');
    try {
      await trava.query(sql, [id]);
      await fn();
    } finally {
      await trava.query('ROLLBACK').catch(() => undefined);
    }
  }

  it('espera na cliente já com profissionais (atual e pedido) e serviços; a reserva ainda está livre', async () => {
    const c = await criarCenario();
    const { id, itens: [a, b] } = await criarComItens(c, [{ hora: '10:00' }, { hora: '11:00', servicoId: c.C }]);
    const { clienteId } = await reservaDe(id);
    let p: ReturnType<typeof pedir>;
    await comTrava('SELECT 1 FROM cliente WHERE id = $1 FOR UPDATE', clienteId, async () => {
      p = pedir(c, id, [{ itemId: a, hora: '10:00' }, { itemId: b, hora: '15:00', prof: c.bia }]);
      await esperarTrava(espiao, 'FOR KEY SHARE OF c');
      expect(await livre('reserva', id)).toBe(true);
      for (const prof of [c.ana, c.bia]) expect(await livre('profissional', prof)).toBe(false);
      // O serviço do item que NÃO mudou também está travado (dba.md 3.1).
      for (const servico of [c.A, c.C]) expect(await livre('servico', servico)).toBe(false);
    });
    expect(await p!).toMatchObject({ resultado: 'remarcada' });
  });

  it('com a reserva travada pela equipe, espera nela já segurando a cliente; depois decide com a revisão nova', async () => {
    const c = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }]);
    const { clienteId } = await reservaDe(id);
    await trava.query('BEGIN');
    await trava.query('SELECT 1 FROM reserva WHERE id = $1 FOR UPDATE', [id]);
    const p = pedir(c, id, [{ itemId: a, hora: '15:00' }]);
    await esperarTrava(espiao, 'FOR UPDATE OF r');
    expect(await livre('cliente', clienteId)).toBe(false);
    await trava.query('UPDATE reserva SET revisao = revisao + 1 WHERE id = $1', [id]);
    await trava.query('COMMIT');
    expect(await p).toEqual({ resultado: 'mudou' });
    expect((await itemDe(a)).inicio).toEqual(sp(DIA, '10:00'));
  });
});
