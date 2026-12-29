import { randomUUID } from 'node:crypto';

import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { conectar, erroSql, telefoneNovo } from '../../support/sql';

// D-057 (CA-9, CA-21): CHECKs de cliente.email. Contrato em docs/demandas/D-057/dba.md.
let c: pg.Client;
let salaoId: string;

beforeAll(async () => {
  c = await conectar();
  salaoId = (await c.query<{ id: string }>("INSERT INTO salao (nome) VALUES ('Salão D-057') RETURNING id")).rows[0].id;
});

afterAll(async () => {
  await c.end();
});

async function criar(email: string | null): Promise<string> {
  const id = randomUUID();
  await c.query('INSERT INTO cliente (id, salao_id, nome, telefone_e164, email) VALUES ($1, $2, $3, $4, $5)', [
    id,
    salaoId,
    'Maria',
    telefoneNovo(),
    email,
  ]);
  return id;
}

const ANONIMIZAR_SEM_EMAIL = 'UPDATE cliente SET nome = NULL, telefone_e164 = NULL, anonimizada_em = now() WHERE id = $1';
const ANONIMIZAR = 'UPDATE cliente SET nome = NULL, telefone_e164 = NULL, email = NULL, anonimizada_em = now() WHERE id = $1';

describe('D-057: cliente.email', () => {
  it('CA-9: o mesmo e-mail se repete no salão e o nulo é aceito', async () => {
    const ids = [await criar('ana@x.com'), await criar('ana@x.com'), await criar(null)];
    const { rows } = await c.query('SELECT email FROM cliente WHERE id = ANY($1) ORDER BY email NULLS LAST', [ids]);
    expect(rows).toEqual([{ email: 'ana@x.com' }, { email: 'ana@x.com' }, { email: null }]);
  });

  it('CA-21: anonimizar sem limpar o e-mail é recusado; limpando no mesmo UPDATE é aceito', async () => {
    const id = await criar('ana@x.com');
    expect(await erroSql(c.query(ANONIMIZAR_SEM_EMAIL, [id]))).toEqual({
      code: '23514',
      constraint: 'cliente_email_anonimizacao_chk',
    });
    expect((await c.query(ANONIMIZAR, [id])).rowCount).toBe(1);
  });

  it('CA-21: gravar e-mail numa cliente anonimizada é recusado', async () => {
    const id = await criar(null);
    await c.query(ANONIMIZAR_SEM_EMAIL, [id]);
    expect(await erroSql(c.query("UPDATE cliente SET email = 'ana@x.com' WHERE id = $1", [id]))).toEqual({
      code: '23514',
      constraint: 'cliente_email_anonimizacao_chk',
    });
  });

  it.each([
    ['com maiúscula', 'Ana@x.com', 'cliente_email_minusculo_chk'],
    ['vazio', '', 'cliente_email_tamanho_chk'],
    ['com 255 caracteres', 'a'.repeat(255), 'cliente_email_tamanho_chk'],
  ])('e-mail %s é recusado', async (_caso, email, constraint) => {
    expect(await erroSql(criar(email))).toEqual({ code: '23514', constraint });
  });

  it('e-mail com 254 caracteres é aceito', async () => {
    await expect(criar(`${'a'.repeat(248)}@x.com`)).resolves.toEqual(expect.any(String));
  });
});
