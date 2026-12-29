import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { anonimizarCliente } from '@/server/clientes/anonimizar';
import { editar } from '@/server/clientes/servico';
import { criarReserva } from '@/server/reservas/criar-reserva';

import { executarPrisma, urlDoWorker } from '../../support/db';
import { AGORA, DIA, criarCenarioReserva, entradaReserva, sp } from '../../support/reservas';
import type { CenarioReserva } from '../../support/reservas';
import { conectar } from '../../support/sql';

// D-057 CA-24: base com clientes anteriores à migração. Na base deste worker (recriada por arquivo), a migração é
// desfeita pela reversão documentada no cabeçalho dela e aplicada de novo por `prisma migrate deploy` real.

const MIGRACAO = '20261128000000_cliente_email';
const SQL = readFileSync(fileURLToPath(new URL(`../../../prisma/migrations/${MIGRACAO}/migration.sql`, import.meta.url)), 'utf8');

let c: pg.Client;
let cen: CenarioReserva;

const colunaExiste = async () =>
  (await c.query("SELECT 1 FROM information_schema.columns WHERE table_name = 'cliente' AND column_name = 'email'")).rowCount === 1;
const fotografia = async () => (await c.query<{ j: Record<string, unknown> }>('SELECT to_jsonb(t) AS j FROM cliente t ORDER BY id')).rows.map((r) => r.j);

beforeAll(async () => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  c = await conectar();
  cen = await criarCenarioReserva();
});
afterAll(async () => {
  vi.restoreAllMocks();
  await c.end();
});

describe('CA-24: migração sobre clientes existentes', () => {
  it('reverte, reaplica por migrate deploy, não perde nem altera linha e deixa o e-mail nulo', async () => {
    const reversao = SQL.split('\n')
      .filter((l) => /^-- {3}(ALTER|DELETE)/.test(l))
      .map((l) => l.slice(2))
      .join('\n');
    expect(reversao).toContain('DROP COLUMN email');
    await c.query(reversao);
    expect(await colunaExiste()).toBe(false);
    const antes = await fotografia();
    expect(antes.some((x) => x.anonimizada_em !== null)).toBe(true);
    expect(antes.some((x) => x.anonimizada_em === null)).toBe(true);

    const r = executarPrisma(['migrate', 'deploy'], urlDoWorker());
    expect(r.status, r.stderr).toBe(0);
    expect(await colunaExiste()).toBe(true);
    expect(await fotografia()).toEqual(antes.map((x) => ({ ...x, email: null })));
  });

  it('a cliente antiga ativa pode reservar, ser editada e ser anonimizada', async () => {
    const id = cen.s.clientes.ativaId;
    const telefone = cen.s.clientes.telefoneAtiva;
    const ler = async () => (await c.query<{ email: string | null; nome: string | null }>('SELECT email, nome FROM cliente WHERE id = $1', [id])).rows[0];

    // Sem e-mail (equipe) e depois com e-mail (página).
    const equipe = await criarReserva(cen.ctxEquipe, entradaReserva(cen, { cliente: { nome: 'Antiga', telefone, email: '' } }));
    expect(equipe).toMatchObject({ resultado: 'criada', reserva: { clienteId: id } });
    expect((await ler()).email).toBeNull();
    const publica = await criarReserva(
      cen.ctxSistema,
      entradaReserva(cen, {
        itens: [{ servicoId: cen.A, profissionalId: cen.ana, inicio: sp(DIA, '12:00') }],
        cliente: { nome: 'Antiga', telefone, email: 'antiga@x.com' },
      }),
    );
    expect(publica).toMatchObject({ resultado: 'criada', reserva: { clienteId: id } });
    expect((await ler()).email).toBe('antiga@x.com');

    expect(await editar(cen.ctxEquipe, { id, nome: 'Antiga Editada', telefone, email: 'nova@x.com' })).toMatchObject({
      resultado: 'ok',
      cliente: { email: 'nova@x.com' },
    });
    expect(await anonimizarCliente(cen.ctxEquipe, { clienteId: id }, AGORA)).toMatchObject({ resultado: 'anonimizada' });
    expect(await ler()).toEqual({ email: null, nome: null });
  });
});
