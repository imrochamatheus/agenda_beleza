import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';

import OUTFIT from './fonte/outfit-600.json';
import { fotoDeDemonstracao } from './foto-demonstracao';
import { comporNome, gerarPrevia } from './previa';

// D-052 CA-8, CA-10 e V-1 a V-6: dimensões, tinta só na área do texto, níveis de tamanho e nenhuma rede.

const LONGO = 'Instituto de Beleza e Estética Avançada Maria Aparecida dos Santos Vila Madalena';
const NOMES = ['Lú', 'Studio Aurora', 'Espaço Beleza & Bem-Estar da Ana', LONGO, 'W'.repeat(80), 'Łucja “Nails” 💅 Ágüeda & <Cia>', '💅✨ 👩🏽‍🦱'];
const FUNDO = [0x4a, 0x66, 0xd4];

afterEach(() => {
  vi.restoreAllMocks();
});

async function pixels(jpeg: Buffer) {
  const { data, info } = await sharp(jpeg).raw().toBuffer({ resolveWithObject: true });
  expect([info.width, info.height, info.channels]).toEqual([1200, 630, 3]);
  const em = (x: number, y: number) => [...data.subarray((y * 1200 + x) * 3, (y * 1200 + x) * 3 + 3)];
  return { em, distanciaDoFundo: (x: number, y: number) => Math.max(...em(x, y).map((v, i) => Math.abs(v - FUNDO[i]))) };
}

/** Caixa da tinta (pixels diferentes do fundo) entre as linhas `de` e `ate`; null se não há. */
async function tinta(jpeg: Buffer, de: number, ate: number) {
  const { distanciaDoFundo } = await pixels(jpeg);
  let caixa: { x0: number; x1: number; y0: number; y1: number } | null = null;
  for (let y = de; y < ate; y += 1) {
    for (let x = 0; x < 1200; x += 1) {
      if (distanciaDoFundo(x, y) <= 24) continue;
      caixa = caixa === null ? { x0: x, x1: x, y0: y, y1: y } : { x0: Math.min(caixa.x0, x), x1: Math.max(caixa.x1, x), y0: caixa.y0, y1: y };
    }
  }
  return caixa;
}

describe('gerarPrevia', () => {
  it.each(NOMES)('%s: JPEG 1200×630, texto em x 310..890, sem encostar na foto nem na borda, sem rede', async (nome) => {
    const rede = vi.spyOn(globalThis, 'fetch');
    const foto = await fotoDeDemonstracao('larga');
    for (const [jpeg, topo] of [[await gerarPrevia(nome, null), 0], [await gerarPrevia(nome, foto), 364]] as const) {
      expect((await sharp(jpeg).metadata()).format).toBe('jpeg');
      const c = (await tinta(jpeg, topo, 630))!;
      expect(c.x0).toBeGreaterThanOrEqual(310);
      expect(c.x1).toBeLessThanOrEqual(890);
      expect(c.y0).toBeGreaterThan(topo);
      expect(c.y1).toBeLessThan(620);
    }
    expect(rede).not.toHaveBeenCalled();
  }, 20_000);

  it('o nome não toca a marca: há linhas só de fundo entre os dois, no pior caso', async () => {
    const foto = await fotoDeDemonstracao('larga');
    for (const nome of ['Espaço Beleza & Bem-Estar da Ana', LONGO, 'W'.repeat(80)]) {
      expect(await tinta(await gerarPrevia(nome, foto), 552, 556), nome).toBeNull();
      expect(await tinta(await gerarPrevia(nome, null), 505, 520), nome).toBeNull();
    }
  });

  it('V-5: foto larga ocupa 1200×360; retrato, 630×360 em x=285; círculos continuam círculos', async () => {
    for (const [formato, x0, x1] of [['larga', 0, 1199], ['retrato', 285, 914]] as const) {
      const jpeg = await gerarPrevia('Lú', await fotoDeDemonstracao(formato));
      expect(await tinta(jpeg, 0, 350)).toMatchObject({ x0, x1, y0: 0 });
      const { em } = await pixels(jpeg);
      const marrom = (x: number, y: number) => em(x, y)[2] < 140; // #a67b5b × #e8d5c4
      let largura = 0;
      let altura = 0;
      for (let x = 400; x < 800; x += 1) if (marrom(x, 180)) largura += 1;
      for (let y = 0; y < 360; y += 1) if (marrom(600, y)) altura += 1;
      expect(largura).toBeGreaterThan(100);
      expect(Math.abs(largura - altura)).toBeLessThanOrEqual(3);
    }
  });

  it('só símbolos: a marca ocupa o lugar do nome (branco e estrela amarela)', async () => {
    const jpeg = await gerarPrevia('✨✨', null);
    const c = (await tinta(jpeg, 0, 630))!;
    expect(c.y1 - c.y0).toBeGreaterThan(200);
    const { em } = await pixels(jpeg);
    const amarelo = Array.from({ length: 200 }, (_, i) => em(600 + i, 215)).some(([r, g, b]) => r > 230 && g > 200 && b < 120);
    expect(amarelo).toBe(true);
  });

  it('foto ilegível lança', async () => {
    await expect(gerarPrevia('Lú', new Uint8Array([1, 2, 3]))).rejects.toThrow();
  });
});

describe('comporNome', () => {
  it.each([
    ['Lú', '84×1', '104×1'],
    ['Studio Aurora', '84×1', '104×2'],
    ['Espaço Beleza & Bem-Estar da Ana', '68×2', '72×3'],
    [LONGO, '44×3', '56×4'],
    ['W'.repeat(80), '28×4', '36×5'],
  ])('%s: %s com foto, %s sem foto; nada é cortado', (nome, com, sem) => {
    const nivel = (modo: 'comFoto' | 'semFoto') => {
      const c = comporNome(nome, modo)!;
      expect(c.linhas.join(' ').replaceAll(' ', '')).toBe(nome.replaceAll(' ', ''));
      return `${c.corpo}×${c.linhas.length}`;
    };
    expect([nivel('comFoto'), nivel('semFoto')]).toEqual([com, sem]);
  });

  it('palavras largas, uma por linha, não estouram a caixa', () => {
    const c = comporNome(Array(6).fill('W'.repeat(12)).join(' '), 'comFoto')!;
    expect(c.linhas.length * c.entrelinha).toBeLessThanOrEqual(180);
  });

  it('símbolo sem glifo some e os espaços viram um; letra desconhecida com acento cai na letra sem acento', () => {
    expect(comporNome('  Ana 💅  Nails\n✨ ', 'semFoto')!.linhas.join(' ')).toBe('Ana Nails');
    expect(comporNome('Ana\u0301 Ạna', 'semFoto')!.linhas.join(' ')).toBe('Aná Ana');
    expect(comporNome('💅 & !', 'semFoto')).toBeNull();
  });
});

it('a fonte versionada é a Outfit 600 da origem documentada e o JSON saiu dela', () => {
  const woff = readFileSync(new URL('./fonte/outfit-latin-600-normal.woff', import.meta.url));
  const sha = createHash('sha256').update(woff).digest('hex');
  expect(sha).toBe('3d1cd1b42cb525acde934764b2adec41dddf7932e1a965392d285efd56f2c148');
  expect(OUTFIT.sha256).toBe(sha);
  expect(readFileSync(new URL('./fonte/OFL-Outfit.txt', import.meta.url), 'utf8')).toContain('SIL OPEN FONT LICENSE');
});
