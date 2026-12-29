import { describe, expect, it } from 'vitest';

import { uriOtpauth } from '@/server/auth/admin/totp';

import { gerarQrSvg, matrizQr, qrSvgArquivo } from './qr';

describe('gerarQrSvg (CA-2)', () => {
  const svg = gerarQrSvg(uriOtpauth('admin@exemplo.test', 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'), 'QR "do" <app>');
  it('gera SVG acessível, determinístico e sem URL nem script', () => {
    expect(svg).toMatch(/^<svg viewBox="0 0 \d+ \d+" role="img" aria-label="QR &#34;do&#34; &#60;app&#62;"/);
    expect(svg).toContain('<path d="M');
    expect(svg).not.toMatch(/http|<script|href|src=/i);
    expect(gerarQrSvg('x', 'a')).toBe(gerarQrSvg('x', 'a'));
  });
  it('o QR cresce com o conteúdo', () => {
    const lado = (s: string) => Number(/viewBox="0 0 (\d+)/.exec(s)![1]);
    expect(lado(gerarQrSvg('x'.repeat(200), 'a'))).toBeGreaterThan(lado(gerarQrSvg('x', 'a')));
  });
});

describe('matrizQr e qrSvgArquivo (D-052)', () => {
  it('matriz quadrada com os três localizadores; o arquivo é o mesmo SVG com xmlns', () => {
    const m = matrizQr('https://exemplo.test/x');
    const n = m.length;
    expect(m.every((l) => l.length === n)).toBe(true);
    // Localizadores: moldura preta 7×7 nos três cantos e nunca no quarto.
    for (const [l, c] of [[0, 0], [0, n - 7], [n - 7, 0]]) expect(m[l].slice(c, c + 7)).toEqual(Array(7).fill(true));
    const arquivo = qrSvgArquivo('https://exemplo.test/x', 'a');
    expect(arquivo).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox/);
    expect(arquivo.replace(' xmlns="http://www.w3.org/2000/svg"', '')).toBe(gerarQrSvg('https://exemplo.test/x', 'a'));
  });
});
