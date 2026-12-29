import { expect, test, type APIResponse } from '@playwright/test';

import { siteConfig } from '../src/lib/site';
import { analisarComAxe, semRolagemHorizontal } from './suporte/vitrine';

// D-053: ícones (CA-11) e marca nos cabeçalhos internos (CA-14, V-8 a V-10), sem banco.

test('CA-11: os três ícones respondem como imagem e o <head> os referencia', async ({ page, request }) => {
  const tipo = (r: APIResponse) => [r.status(), r.headers()['content-type']?.split(';')[0]];
  expect(tipo(await request.get('/icon.svg'))).toEqual([200, 'image/svg+xml']);
  expect(tipo(await request.get('/favicon.ico'))).toEqual([200, 'image/x-icon']);
  expect(tipo(await request.get('/apple-icon.png'))).toEqual([200, 'image/png']);
  await page.goto('/');
  const referencias = await page
    .locator('head link[rel="icon"], head link[rel="apple-touch-icon"]')
    .evaluateAll((links) => links.map((l) => new URL((l as HTMLLinkElement).href).pathname).sort());
  expect(referencias).toEqual(['/apple-icon.png', '/favicon.ico', '/icon.svg']);
});

const NOME_LONGO = 'Espaço de Beleza e Bem-Estar Maria Aparecida dos Santos Filhas';
const CABECALHOS = [
  { nome: 'plataforma', url: '/dev/componentes', texto: null },
  { nome: 'salão', url: '/dev/componentes?layout=publico-salao', texto: 'Salão Exemplo' },
  { nome: 'painel', url: '/dev/componentes?layout=painel', texto: 'Salão Exemplo' },
  { nome: 'admin', url: '/dev/componentes?layout=admin', texto: 'Administração da plataforma' },
];

for (const largura of [320, 375, 1280]) {
  for (const { nome, url, texto } of CABECALHOS) {
    test(`CA-14: cabeçalho ${nome} em ${largura} px`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: 812 });
      await page.goto(url);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const cabecalho = page.getByRole('banner');
      const palavra = cabecalho.getByRole('img', { name: siteConfig.name, exact: true });
      await expect(palavra).toHaveCount(1);
      await expect(palavra).toHaveCSS('color', 'rgb(43, 33, 28)');

      if (texto) {
        const rotulo = cabecalho.getByText(texto, { exact: true });
        // Só o nome do salão varia; o rótulo do admin é fixo.
        if (texto === 'Salão Exemplo') await rotulo.evaluate((e, longo) => (e.textContent = longo), NOME_LONGO);
        const m = await palavra.evaluate((svg) => {
          const vizinho = svg.parentElement!.nextElementSibling!;
          // Um item inline-block sem altura pousa na linha de base da primeira linha.
          const marco = document.createElement('span');
          marco.style.display = 'inline-block';
          vizinho.prepend(marco);
          const base = marco.getBoundingClientRect().bottom;
          marco.remove();
          const p = svg.getBoundingClientRect();
          const v = vizinho.getBoundingClientRect();
          const c = svg.closest('header')!.getBoundingClientRect();
          return { baseDoNome: base, baseDaPalavra: p.bottom - (p.height * 44) / 144, folga: v.left - p.right, pe: c.bottom - p.bottom };
        });
        expect(Math.abs(m.baseDoNome - m.baseDaPalavra)).toBeLessThanOrEqual(1);
        expect(m.folga).toBeGreaterThanOrEqual(8);
        expect(m.pe).toBeGreaterThanOrEqual(8);
      }

      const caixa = (await palavra.boundingBox())!;
      expect(Math.abs(caixa.height - (largura < 768 ? 36 : 40))).toBeLessThanOrEqual(1);
      expect(Math.abs(caixa.width - (caixa.height * 227) / 144)).toBeLessThanOrEqual(1);
      await semRolagemHorizontal(page, `${nome} em ${largura}`);
    });
  }
}

test('V-9: a demonstração da marca na vitrine não tem violações do axe', async ({ page }) => {
  await page.goto('/dev/componentes');
  await expect(page.getByRole('img', { name: siteConfig.name, exact: true })).toHaveCount(3);
  await analisarComAxe(page, 'marca na vitrine');
});
