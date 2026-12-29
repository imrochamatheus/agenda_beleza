import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GET as baixarNaVitrine } from '@/app/dev/configuracoes/qr/[formato]/route';
import { matrizQr } from '@/server/qr';

import { arquivoDoQr, linkDoSalao } from './divulgacao';

// D-052 CA-23: PNG e SVG contêm exatamente a matriz do link completo, com margem de 4 módulos.

const SLUG = 'a'.repeat(60);
const URL_DO_LINK = `https://exemplo.test/${SLUG}`;

beforeEach(() => {
  vi.stubEnv('DATABASE_URL', 'postgresql://u:s@localhost:5432/b');
  vi.stubEnv('APP_URL', 'https://exemplo.test');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

/** Lê a imagem pelo centro de cada módulo; confere que a margem é branca e devolve a matriz sem ela. */
async function lerMatriz(imagem: Buffer, modulos: number): Promise<boolean[][]> {
  const { data, info } = await sharp(imagem).flatten({ background: '#fff' }).greyscale().raw().toBuffer({ resolveWithObject: true });
  const passo = info.width / (modulos + 8);
  const escuro = (l: number, c: number) => data[Math.floor((l + 0.5) * passo) * info.width + Math.floor((c + 0.5) * passo)] < 128;
  for (let i = 0; i < modulos + 8; i += 1) {
    for (const m of [0, 3, modulos + 4, modulos + 7]) expect(escuro(i, m) || escuro(m, i)).toBe(false);
  }
  return Array.from({ length: modulos }, (_, l) => Array.from({ length: modulos }, (_, c) => escuro(l + 4, c + 4)));
}

describe('CA-23: arquivos', () => {
  const esperada = matrizQr(URL_DO_LINK);

  it('PNG de pelo menos 1024×1024, preto e branco, com a matriz do link', async () => {
    const r = await arquivoDoQr(SLUG, 'png');
    expect(Object.fromEntries(r.headers)).toMatchObject({
      'content-type': 'image/png',
      'content-disposition': `attachment; filename="qr-${SLUG}.png"`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    });
    const png = Buffer.from(await r.arrayBuffer());
    const { width, height } = await sharp(png).metadata();
    expect(width).toBeGreaterThanOrEqual(1024);
    expect(height).toBe(width);
    expect(width! % (esperada.length + 8)).toBe(0);
    const { data } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    expect([...new Set(data)].sort()).toEqual([0, 255]);
    expect(await lerMatriz(png, esperada.length)).toEqual(esperada);
  });

  it('SVG abre sozinho e tem a mesma matriz', async () => {
    const r = await arquivoDoQr(SLUG, 'svg');
    expect(r.headers.get('content-disposition')).toBe(`attachment; filename="qr-${SLUG}.svg"`);
    expect(r.headers.get('content-type')).toBe('image/svg+xml; charset=utf-8');
    const svg = await r.text();
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    const lado = esperada.length + 8;
    expect(await lerMatriz(await sharp(Buffer.from(svg), { density: 72 * 10 }).resize(lado * 10).png().toBuffer(), esperada.length)).toEqual(esperada);
  });

  it('o link e o QR da tela são os mesmos dos arquivos', async () => {
    const { url, qrSvg } = linkDoSalao(SLUG);
    expect(url).toBe(URL_DO_LINK);
    expect((await (await arquivoDoQr(SLUG, 'svg')).text()).replace(' xmlns="http://www.w3.org/2000/svg"', '')).toBe(qrSvg);
  });
});

describe('vitrine /dev/configuracoes/qr/[formato]', () => {
  const pedir = (formato: string, q = '') =>
    baixarNaVitrine(new Request(`http://localhost/dev/configuracoes/qr/${formato}${q}`), { params: Promise.resolve({ formato }) });
  it('404 sem a vitrine ou com formato desconhecido; nomes conforme o slug', async () => {
    vi.stubEnv('VITRINE_COMPONENTES', 'true');
    expect((await pedir('svg')).headers.get('content-disposition')).toContain('qr-studio-exemplo.svg');
    expect((await pedir('png', '?slug=longo')).headers.get('content-disposition')).toMatch(/qr-[a-z0-9-]{60}\.png/);
    expect((await pedir('gif')).status).toBe(404);
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VITRINE_COMPONENTES', 'false');
    expect((await pedir('png')).status).toBe(404);
  });
});
