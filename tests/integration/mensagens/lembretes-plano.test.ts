import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { Prisma } from '@/generated/prisma/client';
import { janelaDoLembrete } from '@/server/mensagens/prazo-lembrete';
import { candidatasALembrete } from '@/server/repos/mensagem';

import { conectar, telefoneNovo } from '../../support/sql';

// D-056 CA-28: plano do fragmento REAL da listagem com volume (20 salões, 40.000 reservas, um terço
// confirmado), custom e genérico. Só ANALYZE, sem enable_seqscan = off. Impresso com [D-056-plano].

const H = 3_600_000;
const AGORA = new Date('2032-01-15T12:00:00Z');
let c: pg.Client;

beforeAll(async () => {
  c = await conectar();
  for (let k = 0; k < 20; k += 1) {
    const salao = (await c.query<{ id: string }>("INSERT INTO salao (nome) VALUES ('Plano') RETURNING id")).rows[0].id;
    const id = async (sql: string, args: unknown[]) => (await c.query<{ id: string }>(sql, args)).rows[0].id;
    const prof = await id("INSERT INTO profissional (salao_id, nome) VALUES ($1, 'P') RETURNING id", [salao]);
    const serv = await id("INSERT INTO servico (salao_id, nome, preco_centavos, duracao_min) VALUES ($1, 'S', 100, 30) RETURNING id", [salao]);
    const cli = await id("INSERT INTO cliente (salao_id, nome, telefone_e164) VALUES ($1, 'C', $2) RETURNING id", [salao, telefoneNovo()]);
    await c.query(
      `WITH r AS (
         INSERT INTO reserva (salao_id, cliente_id, inicio, fim, status, origem)
         SELECT $1, $2, $5::timestamptz + (g - 1500) * interval '1 hour', $5::timestamptz + (g - 1500) * interval '1 hour' + interval '30 minutes',
                (CASE WHEN g % 3 = 0 THEN 'confirmado' ELSE 'concluido' END)::status_reserva, 'equipe'
           FROM generate_series(1, 2000) g RETURNING id, inicio, fim, status)
       INSERT INTO reserva_item (salao_id, reserva_id, servico_id, profissional_id, ordem, inicio, fim, ocupado_ate, status, preco_centavos, duracao_min, atualizado_em)
       SELECT $1, r.id, $3, $4, 0, r.inicio, r.fim, r.fim, r.status, 100, 30, r.inicio - interval '40 days' FROM r`,
      [salao, cli, serv, prof, AGORA],
    );
  }
  await c.query("INSERT INTO mensagem (salao_id, reserva_id, tipo, canal, revisao, estado) SELECT salao_id, id, 'confirmacao', 'whatsapp', 0, 'enviada' FROM reserva");
  await c.query('ANALYZE');
}, 120_000);
afterAll(async () => {
  await c.end();
});

const plano = (rows: { 'QUERY PLAN': string }[]) => rows.map((l) => l['QUERY PLAN']).join('\n');

describe('CA-28: a listagem usa reserva_confirmada_inicio_idx', () => {
  // Janela de 24 h do lembrete e uma janela larga (10 dias) que enche o lote.
  const larga = { depoisDe: AGORA, ate: new Date(AGORA.getTime() + 240 * H), carenciaMs: 27 * H };
  it.each([
    ['regime', janelaDoLembrete(AGORA, 24 * H)],
    ['lote cheio', larga],
  ])('%s: custom e genérico, sem Seq Scan em reserva', async (nome, janela) => {
    const sql = Prisma.sql`SELECT r.salao_id::text, r.id::text ${candidatasALembrete(janela)} ORDER BY r.inicio, r.id LIMIT ${500}::int`;
    const valores = sql.values.map((v) => (v instanceof Date ? v.toISOString() : v));
    const achadas = await c.query(sql.text, valores);
    expect(achadas.rowCount).toBe(nome === 'regime' ? 20 : 500);
    const custom = plano((await c.query(`EXPLAIN (ANALYZE, BUFFERS) ${sql.text}`, valores)).rows);
    await c.query('BEGIN');
    await c.query('SET LOCAL plan_cache_mode = force_generic_plan');
    await c.query(`PREPARE plano_d056 AS ${sql.text}`);
    const generico = plano((await c.query(`EXPLAIN (ANALYZE, BUFFERS) EXECUTE plano_d056(${valores.map((v) => c.escapeLiteral(String(v))).join(', ')})`)).rows);
    await c.query('ROLLBACK');
    await c.query('DEALLOCATE ALL');
    console.info(`[D-056-plano] ${nome} custom\n${custom}\n[D-056-plano] ${nome} genérico\n${generico}`);
    for (const texto of [custom, generico]) {
      expect(texto).toMatch(/(Index Scan|Index Only Scan|Bitmap Index Scan)( using| on) reserva_confirmada_inicio_idx/);
      expect(texto).not.toMatch(/Seq Scan on reserva\b/);
    }
  }, 60_000);
});
