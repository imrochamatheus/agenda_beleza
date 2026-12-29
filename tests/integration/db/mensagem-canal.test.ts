import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { conectar, criarCliente, criarProfissional, criarSalao, erroSql, inserirReserva } from '../../support/sql';

// D-056, migração 20261229000200_mensagem_canal (contrato em docs/demandas/D-056/dba.md §7 a §11): os três
// CHECKs do canal e o plano da contagem do mês.
let c: pg.Client;
let salaoId: string;
let reservaId: string;
let revisao = 0;

beforeAll(async () => {
  c = await conectar();
  salaoId = await criarSalao(c);
  reservaId = await inserirReserva(c, {
    salaoId,
    profissionalId: await criarProfissional(c, salaoId),
    clienteId: await criarCliente(c, salaoId),
    inicio: '2031-01-10T13:00:00Z',
    fim: '2031-01-10T14:00:00Z',
  });
});
afterAll(async () => {
  await c.end();
});

const inserir = (tipo: string, canal: string | null, telefone: string | null, email: string | null) =>
  c.query(
    `INSERT INTO mensagem (salao_id, reserva_id, tipo, canal, revisao, destinatario_e164, destinatario_email)
     VALUES ($1, $2, $3::tipo_mensagem, $4::canal_mensagem, $5, $6, $7)`,
    [salaoId, reservaId, tipo, canal, (revisao += 1), telefone, email],
  );

describe('CHECKs do canal', () => {
  it('aceita cada canal com o próprio destinatário ou sem nenhum, e a confirmação antiga por WhatsApp', async () => {
    await inserir('lembrete', 'whatsapp', '+5511988887777', null);
    await inserir('lembrete', 'email', null, 'ana@exemplo.test');
    await inserir('remarcacao', 'email', null, null);
    await inserir('confirmacao', 'whatsapp', null, null);
  });

  it.each([
    ['whatsapp com e-mail', 'lembrete', 'whatsapp', null, 'ana@exemplo.test', 'mensagem_destinatario_canal_chk'],
    ['email com telefone', 'lembrete', 'email', '+5511988887777', null, 'mensagem_destinatario_canal_chk'],
    ['confirmação por e-mail', 'confirmacao', 'email', null, null, 'mensagem_canal_tipo_chk'],
    ['e-mail sem domínio', 'lembrete', 'email', null, 'ana@exemplo', 'mensagem_destinatario_email_chk'],
    ['e-mail com quebra de linha', 'lembrete', 'email', null, 'ana@exemplo.test\nBcc: x@y.test', 'mensagem_destinatario_email_chk'],
    ['e-mail com mais de 254', 'lembrete', 'email', null, `${'a'.repeat(243)}@exemplo.test`, 'mensagem_destinatario_email_chk'],
  ])('recusa %s', async (_nome, tipo, canal, telefone, email, constraint) => {
    expect(await erroSql(inserir(tipo, canal, telefone, email))).toEqual({ code: '23514', constraint });
  });

  it('o canal não tem valor padrão: sem ele, 23502', async () => {
    expect((await erroSql(inserir('lembrete', null, null, null))).code).toBe('23502');
  });
});

describe('contagem do mês', () => {
  it('com volume, usa mensagem_salao_id_criado_em_idx, sem Seq Scan', async () => {
    await c.query(
      `INSERT INTO mensagem (salao_id, reserva_id, tipo, canal, revisao, estado, criado_em)
       SELECT $1, $2, 'lembrete', 'whatsapp', 1000 + g, 'enviada', '2030-01-01T00:00:00Z'::timestamptz + g * interval '1 hour'
         FROM generate_series(1, 20000) g`,
      [salaoId, reservaId],
    );
    await c.query('ANALYZE mensagem');
    // O mesmo texto de contarLembretesNoMes (repos/mensagem.ts).
    const r = await c.query<Record<string, string>>(
      `EXPLAIN SELECT count(*)::int AS total FROM mensagem m
        WHERE m.salao_id = $1::uuid AND m.criado_em >= $2::timestamptz AND m.criado_em < $3::timestamptz
          AND m.tipo = 'lembrete' AND m.canal = 'whatsapp'
          AND (m.estado IN ('pendente', 'enviando', 'enviada') OR (m.estado = 'falhou' AND m.erro_codigo = 'resultado_incerto'))`,
      [salaoId, '2030-03-01T03:00:00Z', '2030-04-01T03:00:00Z'],
    );
    const plano = r.rows.map((x) => x['QUERY PLAN']).join('\n');
    expect(plano).toContain('mensagem_salao_id_criado_em_idx');
    expect(plano).not.toContain('Seq Scan');
  });
});
