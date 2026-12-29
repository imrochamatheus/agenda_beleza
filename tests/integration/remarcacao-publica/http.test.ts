import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { resolve } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { segredoDeAvaliacao } from '@/server/avaliacoes/config';

import { urlDoWorker } from '../../support/db';
import { criarCenario, criarComItens, db } from '../reservas/alteracao/apoio';

import { acessoDe } from './apoio';

// D-058 CA-3, CA-21: status, cabeçalhos e corpo de verdade, com `next start` na base deste worker.

const RAIZ = resolve(import.meta.dirname, '../../..');
const NEXT = resolve(RAIZ, 'node_modules/next/dist/bin/next');
let filho: ChildProcess | undefined;
let base = '';

const portaLivre = () =>
  new Promise<number>((ok, falha) => {
    const s = createServer();
    s.once('error', falha);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => ok(port));
    });
  });

beforeAll(async () => {
  const env = { ...process.env, NODE_ENV: 'production' } as NodeJS.ProcessEnv;
  if (!existsSync(resolve(RAIZ, '.next/BUILD_ID'))) execFileSync(process.execPath, [NEXT, 'build'], { cwd: RAIZ, env, stdio: 'ignore' });
  const porta = await portaLivre();
  base = `http://127.0.0.1:${porta}`;
  filho = spawn(process.execPath, [NEXT, 'start', '-p', String(porta), '-H', '127.0.0.1'], {
    cwd: RAIZ,
    // O mesmo segredo dos dois lados: fora de teste ele é obrigatório.
    env: { ...env, AVALIACAO_SEGREDO: segredoDeAvaliacao(), DATABASE_URL: urlDoWorker(), PROTECAO_LIMITE_IP_DISPONIBILIDADE: '1000' },
    stdio: 'ignore',
  });
  const limite = Date.now() + 60_000;
  while (!(await fetch(`${base}/termos`).then((r) => r.ok, () => false))) {
    if (Date.now() > limite) throw new Error('next start não respondeu');
    await new Promise((r) => setTimeout(r, 200));
  }
}, 600_000);
afterAll(() => {
  if (filho && filho.exitCode === null) filho.kill('SIGKILL');
});

const pegar = (slug: string, token: string) => fetch(`${base}/${slug}/remarcar/${token}`, { redirect: 'manual' });

/** `criarComItens` usa o relógio dos testes: leva os itens para daqui a `dias`, às 10:00 do salão. */
async function moverPara(reservaId: string, dias: number) {
  await db().$executeRaw`
    UPDATE reserva_item SET inicio = d.t, fim = d.t + duracao_min * interval '1 minute', ocupado_ate = d.t + duracao_min * interval '1 minute'
      FROM (SELECT (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') + ${dias} * interval '1 day' + interval '10 hours') AT TIME ZONE 'America/Sao_Paulo' AS t) d
     WHERE reserva_id = ${reservaId}::uuid`;
}

describe('respostas HTTP', () => {
  it('sempre 200 com os três cabeçalhos; toda recusa tem o mesmo corpo, a menos da própria URL', async () => {
    const c = await criarCenario();
    const boa = await criarComItens(c, [{ hora: '10:00' }]);
    await moverPara(boa.id, 3);
    const passada = await criarComItens(c, [{ hora: '12:00' }]);
    await moverPara(passada.id, -3);
    const a = await acessoDe(c, boa.id);
    const p = await acessoDe(c, passada.id);
    const recusas: string[] = [];
    for (const [slug, token, vale] of [
      [a.slug, a.token, true],
      [a.slug, 'x'.repeat(64), false],
      [p.slug, p.token, false],
      ['salao-que-nao-existe', a.token, false],
    ] as const) {
      const r = await pegar(slug, token);
      expect(r.status).toBe(200);
      expect(r.headers.get('referrer-policy')).toBe('strict-origin');
      expect(r.headers.get('cache-control')).toContain('no-store');
      expect(r.headers.get('x-robots-tag')).toBe('noindex');
      const html = await r.text();
      const corpo = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
      expect(corpo.includes('Seu agendamento')).toBe(vale);
      expect(html.includes(c.s.nome)).toBe(vale);
      if (!vale) {
        expect(corpo).not.toContain(token);
        recusas.push(corpo);
      }
    }
    expect(new Set(recusas).size).toBe(1);
    expect(recusas[0]).toContain('Link inválido ou expirado.');
  });
});
