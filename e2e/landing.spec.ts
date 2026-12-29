import { expect, test, type Page } from '@playwright/test';

import { siteConfig } from '../src/lib/site';
import { analisarComAxe, percorrerComTab, semRolagemHorizontal, tabAte } from './suporte/vitrine';

// D-053: página inicial, sem banco. Cobre também D-036 CA-10 e CA-11.

const LARGURAS = [
  { width: 320, height: 640 },
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
];

/** design.md §2: trocar só estes valores não pode exigir mudança no CSS da página (R2-CA-2). */
const PALETA_ALTERNATIVA = `:root {
  --cor-inicio-fundo: #fff4ec; --cor-inicio-superficie: #ffffff; --cor-inicio-tinta: #3b0f2b;
  --cor-inicio-realce: #a63a10; --cor-inicio-contorno: #c2481a; --cor-inicio-principal: #ff6f3c;
  --cor-inicio-principal-forte: #ff8a5e; --cor-inicio-sobre-principal: #3b0f2b;
  --cor-inicio-destaque: #ffe14a; --cor-inicio-destaque-forte: #ffd21f; --cor-inicio-sobre-destaque: #3b0f2b;
  --cor-inicio-suave: #ffd3bd; --cor-inicio-sobre-suave: #3b0f2b; --cor-inicio-escura: #3b0f2b;
  --cor-inicio-sobre-escura: #ffffff;
}`;

async function abrir(page: Page) {
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

async function abrirDuvidas(page: Page) {
  const perguntas = page.locator('#duvidas summary');
  await expect(perguntas).toHaveCount(8);
  for (const pergunta of await perguntas.all()) await pergunta.click();
  await expect(page.locator('#duvidas details[open]')).toHaveCount(8);
}

for (const viewport of LARGURAS) {
  test(`${viewport.width} px: sem rolagem horizontal, textos inteiros, alinhamento e axe`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await abrir(page);
    await semRolagemHorizontal(page, `/ em ${viewport.width}`);

    // Folhas das ilustrações: nada cortado e nada em duas linhas.
    const problemas = await page.locator('[role="img"] :is(p, span, strong)').evaluateAll((folhas) => {
      const linhas = (e: Element) => {
        const alcance = document.createRange();
        alcance.selectNodeContents(e);
        return new Set([...alcance.getClientRects()].map((r) => Math.round(r.top))).size;
      };
      return folhas
        .filter((e) => {
          // clientWidth é 0 em elemento inline: nele, a caixa que o contém responde pelo corte.
          const cortado = [e, e.parentElement!].some((x) => x.clientWidth > 0 && x.scrollWidth > x.clientWidth);
          return cortado || linhas(e) !== 1;
        })
        .map((e) => e.textContent);
    });
    expect(problemas).toEqual([]);

    // Textos da equipe com largura de leitura: em 768 px esta coluna já chegou a partir palavras ao meio.
    const textos = page.getByRole('region', { name: /^A equipe inteira/ }).locator('li p');
    await expect(textos).toHaveCount(3);
    const larguras = await textos.evaluateAll((ps) => ps.map((p) => p.getBoundingClientRect().width));
    expect(Math.min(...larguras)).toBeGreaterThanOrEqual(200);

    // Uma só linha vertical: marca, títulos à esquerda e rodapé.
    const marcas = page.getByRole('link', { name: siteConfig.name, exact: true });
    const h1 = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
    for (const alvo of [marcas.first(), marcas.last(), page.getByRole('heading', { name: 'Dúvidas frequentes' })]) {
      expect(Math.abs((await alvo.boundingBox())!.x - h1.x)).toBeLessThanOrEqual(1);
    }

    await analisarComAxe(page, `/ em ${viewport.width}, dúvidas fechadas`);
    await abrirDuvidas(page);
    await semRolagemHorizontal(page, `/ em ${viewport.width}, dúvidas abertas`);
    await analisarComAxe(page, `/ em ${viewport.width}, dúvidas abertas`);
  });

  test(`${viewport.width} px: marca e mascote sem deformar, mascote junto do título das dúvidas`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await abrir(page);
    const desktop = viewport.width >= 768;
    for (const palavra of await page.getByRole('img', { name: siteConfig.name, exact: true }).all()) {
      const caixa = (await palavra.boundingBox())!;
      expect(caixa.height).toBeCloseTo(desktop ? 68 : 48, 0);
      expect(caixa.width / caixa.height).toBeCloseTo(227 / 144, 1);
    }
    const mascote = page.locator('#duvidas img');
    await mascote.scrollIntoViewIfNeeded();
    await expect.poll(() => mascote.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
    const imagem = (await mascote.boundingBox())!;
    const titulo = (await page.getByRole('heading', { name: 'Dúvidas frequentes' }).boundingBox())!;
    expect(imagem.width).toBeCloseTo(desktop ? 224 : 96, 0);
    if (desktop) expect(imagem.y).toBeGreaterThanOrEqual(titulo.y + titulo.height);
    else expect(imagem.x).toBeGreaterThanOrEqual(titulo.x + titulo.width);
  });

  test(`${viewport.width} px: alvos de toque com pelo menos 44 px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await abrir(page);
    const alvos = await page.locator('a[href], summary').evaluateAll((elementos) =>
      elementos.map((e) => {
        const { width, height } = e.getBoundingClientRect();
        // Dentro de frase, só a altura é exigida (web-design V-16).
        return { texto: e.textContent, width, height, naFrase: e.parentElement!.tagName === 'P' };
      }),
    );
    expect(alvos.length).toBeGreaterThan(15);
    expect(alvos.filter((a) => a.height < 44 || (a.width < 44 && !a.naFrase))).toEqual([]);
  });
}

test('CA-22: em 375×812, h1 em duas linhas e botão principal inteiro na tela', async ({ page }) => {
  await abrir(page);
  const h1 = page.getByRole('heading', { level: 1 });
  const linhas = await h1.evaluate(
    (e) => e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight),
  );
  expect(Math.round(linhas)).toBe(2);
  await expect(h1).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('link', { name: 'Criar minha conta' }).first()).toBeInViewport({ ratio: 1 });
});

test('CA-21: ordem do Tab, foco visível e cadastro por Enter', async ({ page }) => {
  await abrir(page);
  await page.locator('a[href], summary').evaluateAll((elementos) =>
    elementos.forEach((e, i) => ((e as HTMLElement).dataset.e2eChave = `${i}:${
      e.textContent || e.querySelector('[role="img"]')?.getAttribute('aria-label')
    }`)),
  );
  const paradas = await percorrerComTab(page);
  expect(paradas.map((p) => p.chave.replace(/^\d+:/, ''))).toEqual([
    'Pular para o conteúdo',
    siteConfig.name,
    'Entrar',
    'Criar conta',
    'Criar minha conta',
    ...(await page.locator('#duvidas summary').allTextContents()),
    'Criar minha conta',
    'Entrar',
    siteConfig.name,
    'Dúvidas',
    'Termos de Uso',
    'Política de Privacidade',
  ]);
  for (const p of paradas) {
    expect(p.outlineStyle, p.chave).toBe('solid');
    expect(p.outlineWidth, p.chave).toBeGreaterThanOrEqual(2);
  }

  await abrir(page);
  await tabAte(page, (e) => e.texto === 'Criar minha conta');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/cadastro$/);
});

test('V-12: o contorno do foco usa a cor de texto de cada fundo', async ({ page }) => {
  await abrir(page);
  const corDoFoco = async (indice: number) => {
    const botao = page.getByRole('link', { name: 'Criar minha conta' }).nth(indice);
    await botao.focus();
    return botao.evaluate((e) => {
      const s = getComputedStyle(e);
      return { contorno: s.outlineColor, texto: getComputedStyle(e.closest('section')!).color };
    });
  };
  await page.keyboard.press('Tab'); // liga o :focus-visible para o foco por script
  const claro = await corDoFoco(0);
  const principal = await corDoFoco(1);
  expect(claro.contorno).toBe(claro.texto);
  expect(principal.contorno).toBe(principal.texto);
  expect(principal.contorno).not.toBe(claro.contorno);
});

test('R2-CA-3: dúvidas abrem por Enter e por Espaço e ficam abertas juntas', async ({ page }) => {
  await abrir(page);
  await tabAte(page, (e) => e.tag === 'SUMMARY');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Você e quem marca usam o navegador', { exact: false })).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(page.getByText('informa nome e celular e aceita os termos', { exact: false })).toBeVisible();
  await expect(page.locator('#duvidas details[open]')).toHaveCount(2);
});

for (const width of [375, 1280]) {
  test(`R2-CA-2: paleta alternativa em ${width} px sem violações do axe`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await abrir(page);
    await page.addStyleTag({ content: PALETA_ALTERNATIVA });
    await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('color', 'rgb(59, 15, 43)');
    await abrirDuvidas(page);
    await analisarComAxe(page, `/ em ${width} com a paleta alternativa`);
  });
}

test('R2-CA-4: /cadastro não baixa a fonte da página inicial e mantém tema e cabeçalho', async ({ browser, baseURL }) => {
  const fontesDe = async (caminho: string) => {
    const contexto = await browser.newContext({ baseURL });
    const page = await contexto.newPage();
    const urls = new Set<string>();
    page.on('request', (r) => {
      if (/\.woff2(\?|$)/.test(r.url())) urls.add(new URL(r.url()).pathname);
    });
    await page.goto(caminho, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    return { page, urls: [...urls], fechar: () => contexto.close() };
  };

  const inicio = await fontesDe('/');
  const cadastro = await fontesDe('/cadastro');
  expect(cadastro.urls.length).toBeGreaterThan(0);
  expect(cadastro.urls.filter((u) => !inicio.urls.includes(u))).toEqual([]);
  expect(inicio.urls.filter((u) => !cadastro.urls.includes(u))).toHaveLength(1);

  const familia = (page: Page, seletor: string) =>
    page.locator(seletor).first().evaluate((e) => getComputedStyle(e).fontFamily);
  expect(await familia(inicio.page, 'h1')).toMatch(/fonteInicio/i);
  expect(await familia(cadastro.page, 'h1')).toMatch(/fonteTitulo/i);
  expect(await familia(cadastro.page, 'body')).toMatch(/fonteCorpo/i);
  await expect(cadastro.page.locator('body')).toHaveCSS('background-color', 'rgb(250, 246, 241)');
  const links = cadastro.page.getByRole('banner').getByRole('link');
  await expect(links).toHaveCount(3);
  for (const [i, nome] of [siteConfig.name, 'Entrar', 'Criar conta'].entries()) {
    await expect(links.nth(i)).toHaveAccessibleName(nome);
  }
  await inicio.fechar();
  await cadastro.fechar();
});
