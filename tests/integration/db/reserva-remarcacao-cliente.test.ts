import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { conectar, criarCenario, erroSql, inserirReservaComItens } from '../../support/sql';

// D-058 T-1: restrições de `reserva_remarcacao_cliente` no PostgreSQL real (dba.md §4).
let c: pg.Client;
beforeAll(async () => {
  c = await conectar();
});
afterAll(async () => {
  await c.end();
});

const UM = JSON.stringify([{ itemId: 'x' }]);

async function reserva() {
  const b = await criarCenario(c);
  const { reservaId } = await inserirReservaComItens(c, { ...b, itens: [{ profissionalId: b.profissionalId, inicio: new Date('2026-12-01T13:00:00Z') }] });
  return { salaoId: b.salaoId, reservaId };
}

const inserir = (salaoId: string, reservaId: string, o: { revisao?: number; antes?: string; depois?: string } = {}) =>
  c.query('INSERT INTO reserva_remarcacao_cliente (salao_id, reserva_id, revisao, antes, depois) VALUES ($1, $2, $3, $4::jsonb, $5::jsonb)', [
    salaoId,
    reservaId,
    o.revisao ?? 1,
    o.antes ?? UM,
    o.depois ?? UM,
  ]);

describe('reserva_remarcacao_cliente (D-058)', () => {
  it('aceita uma linha por revisão e recusa a revisão repetida', async () => {
    const r = await reserva();
    await inserir(r.salaoId, r.reservaId);
    await inserir(r.salaoId, r.reservaId, { revisao: 2 });
    expect(await erroSql(inserir(r.salaoId, r.reservaId))).toEqual({
      code: '23505',
      constraint: 'reserva_remarcacao_cliente_salao_id_reserva_id_revisao_key',
    });
  });

  it('recusa reserva de outro salão (FK composta)', async () => {
    const [a, b] = [await reserva(), await reserva()];
    expect(await erroSql(inserir(a.salaoId, b.reservaId))).toEqual({
      code: '23503',
      constraint: 'reserva_remarcacao_cliente_salao_id_reserva_id_fkey',
    });
  });

  it('recusa revisão 0 e listas vazias, de outro tipo ou de tamanhos diferentes', async () => {
    const r = await reserva();
    expect(await erroSql(inserir(r.salaoId, r.reservaId, { revisao: 0 }))).toEqual({ code: '23514', constraint: 'reserva_remarcacao_cliente_revisao_chk' });
    for (const o of [{ antes: '[]', depois: '[]' }, { antes: '{}' }, { depois: '"x"' }, { depois: '[{}, {}]' }]) {
      expect(await erroSql(inserir(r.salaoId, r.reservaId, o))).toEqual({ code: '23514', constraint: 'reserva_remarcacao_cliente_itens_chk' });
    }
  });
});
