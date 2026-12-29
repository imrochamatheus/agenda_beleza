import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { executarPrisma, urlDoWorker } from '../../support/db';
import { conectar, criarSalao, erroSql } from '../../support/sql';

// D-055 T-2, CA-32. A base deste worker já nasce migrada: a reversão documentada no cabeçalho a devolve ao formato
// antigo, uma assinatura antiga é gravada e a migração é reaplicada pelo `migrate deploy` real.
const MIGRACAO = '20261229100000_assinatura_valor_reajuste';
const RAIZ = fileURLToPath(new URL('../../..', import.meta.url));

let c: pg.Client;
let antigaId: string;
let formatoAntigo: { colunas: number; checks: number };

type Valores = Record<string, number | string | null>;
const PROMOCAO: Valores = { valor_centavos: 1999, promocao_valor_centavos: 1999, promocao_meses: 12 };
const AVISADA: Valores = {
  ...PROMOCAO,
  reajuste_valor_centavos: 3999,
  reajuste_em: '2028-01-15T12:00:00Z',
  reajuste_avisado_em: '2027-12-11T12:00:00Z',
};

async function inserir(valores: Valores): Promise<string> {
  const salaoId = await criarSalao(c);
  const colunas = ['salao_id', ...Object.keys(valores)];
  const r = await c.query<{ id: string }>(
    `INSERT INTO assinatura (${colunas.join(', ')}) VALUES (${colunas.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    [salaoId, ...Object.values(valores)],
  );
  return r.rows[0].id;
}

/** Comandos de reversão do cabeçalho da migração: as linhas com três espaços depois do "--". */
function reversao(): string {
  const sql = readFileSync(join(RAIZ, 'prisma', 'migrations', MIGRACAO, 'migration.sql'), 'utf8');
  return [...sql.matchAll(/^-- {3}(.*)$/gm)].map((m) => m[1]).join('\n');
}

beforeAll(async () => {
  c = await conectar();
  await c.query(reversao());
  const r = await c.query<{ colunas: number; checks: number }>(
    `SELECT (SELECT count(*)::int FROM information_schema.columns WHERE table_schema = 'public'
               AND table_name = 'assinatura' AND column_name ~ '^(valor|promocao|reajuste)_') AS colunas,
            (SELECT count(*)::int FROM pg_constraint
              WHERE conrelid = 'assinatura'::regclass AND conname ~ '^assinatura_(valor|promocao|reajuste)_') AS checks`,
  );
  formatoAntigo = r.rows[0];
  antigaId = await inserir({ estado: 'ativa', provedor_assinatura_id: 'antiga' });

  const deploy = executarPrisma(['migrate', 'deploy'], urlDoWorker());
  if (deploy.status !== 0) throw new Error(`migrate deploy falhou:\n${deploy.stderr}\n${deploy.stdout}`);
}, 60_000);

afterAll(async () => {
  await c.end();
});

describe('migração do valor da assinatura (CA-32)', () => {
  it('a reversão remove todas as colunas e CHECKs', () => {
    expect(formatoAntigo).toEqual({ colunas: 0, checks: 0 });
  });

  it('a linha antiga fica com 7900, sem promoção nem aviso, e nada mais muda', async () => {
    const r = await c.query('SELECT * FROM assinatura WHERE id = $1', [antigaId]);
    expect(r.rows[0]).toMatchObject({
      estado: 'ativa',
      provedor_assinatura_id: 'antiga',
      valor_centavos: 7900,
      promocao_valor_centavos: null,
      promocao_meses: null,
      reajuste_valor_centavos: null,
      reajuste_em: null,
      reajuste_avisado_em: null,
    });
  });

  it('não deixa default: inserir sem valor falha', async () => {
    expect((await erroSql(inserir({}))).code).toBe('23502');
  });

  it("sim_mp_operacao aceita 'alterarValor'", async () => {
    const r = await c.query("SELECT 'alterarValor'::sim_mp_operacao::text AS v");
    expect(r.rows[0].v).toBe('alterarValor');
  });
});

describe('CHECKs do valor da assinatura', () => {
  it.each<[string, Valores]>([
    ['sem promoção', { valor_centavos: 3999 }],
    ['com promoção', PROMOCAO],
    ['com 1 mês', { ...PROMOCAO, promocao_meses: 1 }],
    ['com 120 meses', { ...PROMOCAO, promocao_meses: 120 }],
    ['avisada, ainda no valor promocional', AVISADA],
    ['com o reajuste aplicado', { ...AVISADA, valor_centavos: 3999 }],
  ])('aceita assinatura %s', async (_nome, valores) => {
    await expect(inserir(valores)).resolves.toEqual(expect.any(String));
  });

  it.each<[string, string, Valores]>([
    ['valor zero', 'assinatura_valor_chk', { valor_centavos: 0 }],
    ['valor promocional sem meses', 'assinatura_promocao_chk', { ...PROMOCAO, promocao_meses: null }],
    ['meses sem valor promocional', 'assinatura_promocao_chk', { ...PROMOCAO, promocao_valor_centavos: null }],
    ['promoção de 0 meses', 'assinatura_promocao_chk', { ...PROMOCAO, promocao_meses: 0 }],
    ['promoção de 121 meses', 'assinatura_promocao_chk', { ...PROMOCAO, promocao_meses: 121 }],
    ['aviso sem valor novo', 'assinatura_reajuste_chk', { ...AVISADA, reajuste_valor_centavos: null }],
    ['aviso sem vigência', 'assinatura_reajuste_chk', { ...AVISADA, reajuste_em: null }],
    ['aviso sem data de envio', 'assinatura_reajuste_chk', { ...AVISADA, reajuste_avisado_em: null }],
    ['aviso sem promoção', 'assinatura_reajuste_chk', { ...AVISADA, promocao_valor_centavos: null, promocao_meses: null }],
    ['aviso de valor igual ao promocional', 'assinatura_reajuste_chk', { ...AVISADA, reajuste_valor_centavos: 1999 }],
    ['vigência igual à data do aviso', 'assinatura_reajuste_chk', { ...AVISADA, reajuste_em: AVISADA.reajuste_avisado_em }],
    ['aumento sem aviso', 'assinatura_valor_contratado_chk', { ...PROMOCAO, valor_centavos: 3999 }],
    ['aumento diferente do avisado', 'assinatura_valor_contratado_chk', { ...AVISADA, valor_centavos: 4999 }],
  ])('recusa %s', async (_nome, constraint, valores) => {
    expect(await erroSql(inserir(valores))).toEqual({ code: '23514', constraint });
  });
});
