import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { get } from 'node:http';
import { createServer } from 'node:net';
import { resolve } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ambienteDoServidorE2E } from '../../../e2e/suporte/ambiente';
import { urlDoWorker } from '../../support/db';
import { criarCenarioReserva } from '../../support/reservas';

// D-026 T-3 (R-1, CA-3): o 308 do slug histórico precisa ser um STATUS HTTP real, não um meta-refresh
// dentro de uma resposta 200 em streaming. Prova com o servidor de produção (`next start`), apontado para a
// base deste worker, e `fetch` com `redirect: 'manual'`. Constrói o app se ainda não houver `.next`.

const RAIZ = resolve(import.meta.dirname, '../../..');
const NEXT = resolve(RAIZ, 'node_modules/next/dist/bin/next');
let filho: ChildProcess | undefined;
let base = '';
let log = '';

async function portaLivre(): Promise<number> {
  return new Promise((ok, falha) => {
    const s = createServer();
    s.once('error', falha);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => ok(port));
    });
  });
}

beforeAll(async () => {
  const env = { ...process.env, NODE_ENV: 'production' } as NodeJS.ProcessEnv;
  if (!existsSync(resolve(RAIZ, '.next/BUILD_ID'))) {
    execFileSync(process.execPath, [NEXT, 'build'], { cwd: RAIZ, env, stdio: 'ignore' });
  }
  const porta = await portaLivre();
  base = `http://127.0.0.1:${porta}`;
  filho = spawn(process.execPath, [NEXT, 'start', '-p', String(porta), '-H', '127.0.0.1'], {
    cwd: RAIZ,
    // D-052: APP_URL só na execução (o build não a conhece); os segredos exigidos em produção vêm do ambiente do E2E.
    env: { ...env, ...ambienteDoServidorE2E(process.env), DATABASE_URL: urlDoWorker(), APP_URL: 'https://exemplo.test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  filho.stdout?.on('data', (d: Buffer) => (log += d.toString()));
  filho.stderr?.on('data', (d: Buffer) => (log += d.toString()));
  const limite = Date.now() + 60_000;
  for (;;) {
    try {
      if ((await fetch(`${base}/termos`)).status === 200) break;
    } catch {
      // ainda subindo
    }
    if (Date.now() > limite) throw new Error(`next start não respondeu:\n${log}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}, 600_000);

afterAll(() => {
  if (filho && filho.exitCode === null) filho.kill('SIGKILL');
});

const pegar = (caminho: string) => fetch(`${base}${caminho}`, { redirect: 'manual' });

describe('CA-3: respostas HTTP reais', () => {
  it('slug histórico: 308 com Location do slug atual e a query preservada', async () => {
    const c = await criarCenarioReserva();
    const r = await pegar(`/${c.s.slugHistorico}?s=${c.A}&data=2026-12-01`);
    expect(r.status).toBe(308);
    expect(r.headers.get('location')).toBe(`/${c.s.slugAtual}?s=${c.A}&data=2026-12-01`);
    const semQuery = await pegar(`/${c.s.slugHistorico}`);
    expect(semQuery.status).toBe(308);
    expect(semQuery.headers.get('location')).toBe(`/${c.s.slugAtual}`);
  });

  it('slug atual: 200 com o nome do salão; inexistente e reservados: 404', async () => {
    const c = await criarCenarioReserva();
    const r = await pegar(`/${c.s.slugAtual}`);
    expect(r.status).toBe(200);
    expect(await r.text()).toContain(c.s.nome);
    for (const caminho of ['/nao-existe-xyz', '/Maiuscula', '/painel-que-nao-existe', '/favicon.ico']) {
      expect((await pegar(caminho)).status, caminho).toBe(404);
    }
  });

  it('rotas estáticas têm precedência: /termos e /privacidade seguem 200', async () => {
    expect((await pegar('/termos')).status).toBe(200);
    expect((await pegar('/privacidade')).status).toBe(200);
  });
});

// `fetch` não troca o Host; `node:http` troca.
function pedir(caminho: string, agente = 'Mozilla/5.0 Chrome/140', host = 'outro-host.test') {
  return new Promise<{ status: number; headers: Record<string, unknown>; corpo: Buffer }>((ok, falha) => {
    get(`${base}${caminho}`, { headers: { host, 'user-agent': agente } }, (r) => {
      const partes: Buffer[] = [];
      r.on('data', (d: Buffer) => partes.push(d));
      r.on('end', () => ok({ status: r.statusCode!, headers: r.headers, corpo: Buffer.concat(partes) }));
    }).on('error', falha);
  });
}

describe('D-052: divulgação por HTTP real', () => {
  it.each(['Mozilla/5.0 (X11; Linux x86_64) Chrome/140', 'facebookexternalhit/1.1', 'WhatsApp/2.23.20', 'Pinterestbot/1.0'])(
    'CA-1, CA-2, CA-6: marcações no <head> com APP_URL, para %s',
    async (agente) => {
      const c = await criarCenarioReserva();
      const url = `https://exemplo.test/${c.s.slugAtual}`;
      const r = await pedir(`/${c.s.slugAtual}?s=${c.A}&data=2026-12-01`, agente);
      const html = r.corpo.toString();
      const cabeca = html.slice(0, html.indexOf('</head>'));
      for (const t of [
        `<link rel="canonical" href="${url}"/>`,
        `<meta property="og:url" content="${url}"/>`,
        '<meta property="og:type" content="website"/>',
        '<meta property="og:locale" content="pt_BR"/>',
        `<meta property="og:image" content="${url}/previa.jpg"/>`,
        '<meta property="og:image:width" content="1200"/>',
        '<meta property="og:image:height" content="630"/>',
        '<meta name="twitter:card" content="summary_large_image"/>',
        `<meta name="twitter:image" content="${url}/previa.jpg"/>`,
      ]) {
        expect(cabeca, t).toContain(t);
      }
      expect(cabeca).toMatch(/<title>[^<]+<\/title>/);
      expect(cabeca).toMatch(/<meta property="og:image:alt" content="Prévia da página de [^"]+"\/>/);
      expect(html).not.toMatch(/outro-host\.test|localhost:3000/);
    },
  );

  it('CA-6, CA-8, CA-11: a imagem responde 200 em JPEG; histórico 308; inexistente e reservado 404', async () => {
    const c = await criarCenarioReserva();
    const r = await pedir(`/${c.s.slugAtual}/previa.jpg`);
    expect([r.status, r.headers['content-type'], r.headers['cache-control']]).toEqual([200, 'image/jpeg', 'public, max-age=3600']);
    expect(r.corpo.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    const h = await pedir(`/${c.s.slugHistorico}/previa.jpg`);
    expect([h.status, h.headers.location]).toEqual([308, `/${c.s.slugAtual}/previa.jpg`]);
    for (const slug of ['nao-existe-xyz', 'painel-x', 'termos']) expect((await pedir(`/${slug}/previa.jpg`)).status, slug).toBe(404);
  });

  it('CA-1, CA-19, R2-8: robots.txt e sitemap.xml com APP_URL da execução e sem nenhum salão', async () => {
    const c = await criarCenarioReserva();
    const robots = (await pedir('/robots.txt')).corpo.toString();
    expect(robots.split('\n')).toEqual(
      expect.arrayContaining(['Allow: /api/fotos/', 'Disallow: /painel$', 'Disallow: /painel/', 'Disallow: /painel?', 'Sitemap: https://exemplo.test/sitemap.xml']),
    );
    const mapa = (await pedir('/sitemap.xml')).corpo.toString();
    expect([...mapa.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1])).toEqual([
      'https://exemplo.test/',
      'https://exemplo.test/termos',
      'https://exemplo.test/privacidade',
    ]);
    expect(mapa).not.toContain(c.s.slugAtual);
  });

  it('CA-20: noindex nas páginas com token; as duas da query mantêm o Referrer-Policy', async () => {
    const c = await criarCenarioReserva();
    for (const caminho of ['/confirmar-email', '/redefinir-senha', '/convite/x', `/${c.s.slugAtual}/avaliar/x`]) {
      const { headers } = await pedir(caminho);
      expect([headers['x-robots-tag'], headers['referrer-policy']], caminho).toEqual(['noindex', 'strict-origin']);
    }
  });
});
