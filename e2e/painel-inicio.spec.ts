import { expect, test, type Page } from '@playwright/test';

import { analisarComAxe, percorrerComTab, semRolagemHorizontal } from './suporte/vitrine';

// D-054 CA-19, CA-22 e critérios visuais V-1 a V-15 e V-17: tela inicial do painel em /dev/painel (mesmos
// componentes e funções puras da página real, dados em memória, relógio fixo, sem banco), 375×812, 768 e 1280 px.

const VISTAS = [
  'pronto', 'completo', 'novo', 'meio', 'causa-servico', 'causa-jornada', 'causa-funcionamento', 'pendente', 'suspenso',
  'vazio', 'terminou', 'fechado', 'fechado-encaixe', 'cheio', 'truncado', 'falha', 'sem-endereco', 'profissional',
  'profissional-sem-jornada', 'longo',
] as const;
const ENDERECO = 'https://agenda.exemplo.com.br/studio-aurora';

async function abrir(page: Page, vista: (typeof VISTAS)[number]) {
  const r = await page.goto(`/dev/painel?vista=${vista}`);
  if (r?.status() !== 200) {
    throw new Error(`/dev/painel respondeu ${r?.status()}: ligue VITRINE_COMPONENTES=true ou libere a porta do E2E (E2E_PORT, padrão 3000).`);
  }
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}
const main = (page: Page) => page.getByRole('main');
const paradas = (page: Page) => page.getByRole('list', { name: 'Próximos atendimentos' }).getByRole('listitem');

test.describe('CA-22, V-8, V-15, V-17: todas as vistas', () => {
  for (const vista of VISTAS) {
    test(vista, async ({ page }) => {
      await abrir(page, vista);
      await expect(main(page).getByRole('heading', { level: 1 })).toHaveCount(1);
      await analisarComAxe(page, vista);
      expect(await main(page).innerText()).not.toContain('R$');
      for (const width of [375, 768, 1280]) {
        await page.setViewportSize({ width, height: 812 });
        await semRolagemHorizontal(page, `${vista} em ${width} px`);
      }
    });
  }

  test('vista desconhecida, repetida ou herdada → 404', async ({ page }) => {
    for (const busca of ['?vista=nada', '?vista=toString', '?vista=novo&vista=meio']) {
      expect((await page.goto(`/dev/painel${busca}`))?.status(), busca).toBe(404);
    }
  });
});

test.describe('hierarquia e composição', () => {
  test('V-1, V-2, V-6: "Hoje" é o maior texto; a primeira cliente cabe na primeira tela; nenhuma caixa', async ({ page }) => {
    await abrir(page, 'pronto');
    const medidas = await main(page).evaluate((m) => {
      const tamanho = (e: Element) => parseFloat(getComputedStyle(e).fontSize);
      return {
        h1: tamanho(m.querySelector('h1')!),
        hoje: tamanho(m.querySelector('#titulo-hoje')!),
        maior: Math.max(...[...m.querySelectorAll('*')].map(tamanho)),
        primeira: m.querySelector('ol li')!.getBoundingClientRect().top + window.scrollY,
      };
    });
    expect(medidas).toMatchObject({ h1: 18, hoje: 28, maior: 28 });
    expect(medidas.primeira).toBeLessThanOrEqual(420);
    const comFundo = () =>
      main(page).evaluate((m) => {
        const amostra = document.createElement('i');
        amostra.style.background = 'var(--cor-superficie-alt)';
        m.append(amostra);
        const alvo = getComputedStyle(amostra).backgroundColor;
        amostra.remove();
        return [...m.querySelectorAll('*')].filter((e) => getComputedStyle(e).backgroundColor === alvo).map((e) => e.getAttribute('aria-labelledby'));
      });
    expect(await comFundo()).toEqual([]);
    await abrir(page, 'completo');
    expect(await comFundo()).toEqual([]);
    await abrir(page, 'novo');
    expect(await comFundo()).toEqual(['titulo-passos']);
  });

  test('V-3, V-4: a cliente é o texto forte; a parada inteira é o alvo e abre o item', async ({ page }) => {
    await abrir(page, 'pronto');
    for (const li of await paradas(page).all()) {
      expect((await li.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expect(li.locator('a, button, input, [tabindex]')).toHaveCount(1);
    }
    const primeira = paradas(page).first();
    await expect(primeira.getByRole('link', { name: 'Maria Souza' })).toHaveCSS('font-weight', '600');
    expect((await primeira.innerText()).split('\n').map((x) => x.trim()).filter(Boolean)).toEqual(
      expect.arrayContaining(['Maria Souza', 'Corte feminino · com Ana']),
    );
    // Clique sobre a hora, longe do nome: a área do link cobre a linha.
    const caixa = (await primeira.boundingBox())!;
    await page.mouse.click(caixa.x + 12, caixa.y + caixa.height - 6);
    await expect(page).toHaveURL(/\/dev\/agenda\?reserva=demo-r1#item-demo-r1-i1$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Reserva' })).toBeVisible();
    await expect(page.locator('#item-demo-r1-i1')).toBeVisible();
  });

  test('V-5: um único botão primário', async ({ page }) => {
    const primarios = () =>
      main(page).evaluate((m) => {
        const amostra = document.createElement('i');
        amostra.style.background = 'var(--cor-primaria)';
        m.append(amostra);
        const cor = getComputedStyle(amostra).backgroundColor;
        amostra.remove();
        return [...m.querySelectorAll('a, button')].filter((e) => getComputedStyle(e).backgroundColor === cor).map((e) => e.textContent);
      });
    for (const [vista, esperado] of [
      ['novo', ['Ir para Assinatura']], ['meio', ['Ir para Serviços']], ['pendente', ['Ir para Assinatura']], ['pronto', ['Nova reserva']], ['suspenso', []],
    ] as const) {
      await abrir(page, vista);
      expect(await primarios(), vista).toEqual(esperado);
    }
  });

  test('V-7: lado a lado só em 1280 px; abaixo disso, Hoje e depois a página', async ({ page }) => {
    await abrir(page, 'pronto');
    const hoje = page.getByRole('region', { name: 'Hoje' });
    const pagina = page.getByRole('region', { name: 'Página do salão' });
    for (const width of [375, 768, 1280]) {
      await page.setViewportSize({ width, height: 812 });
      const [a, b] = [(await hoje.boundingBox())!, (await pagina.boundingBox())!];
      if (width === 1280) {
        expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
        expect(Math.abs(a.y - b.y)).toBeLessThan(2);
      } else {
        expect(b.y, `${width}`).toBeGreaterThanOrEqual(a.y + a.height);
        expect(Math.abs(a.x - b.x)).toBeLessThan(2);
      }
    }
  });

  test('V-10, V-13, V-14: passo atual, "Feito", profissional sem dados do gestor e truncada', async ({ page }) => {
    await abrir(page, 'novo');
    await expect(main(page).getByText('0 de 4 passos prontos')).toBeVisible();
    await expect(page.locator('[aria-current="step"]')).toHaveCount(1);
    await expect(page.locator('[aria-current="step"]')).toContainText('Informar o meio de pagamento');
    await expect(page.locator('[aria-current="step"]')).toContainText('As reservas abrem quando a assinatura é ativada.');
    await expect(main(page).getByText('A página está no ar, mas mostra “Agendamento indisponível”.')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Nova reserva' })).toHaveCount(0);
    await abrir(page, 'meio');
    await expect(main(page).getByText('2 de 4 passos prontos')).toBeVisible();
    await expect(main(page).getByText('Informar o meio de pagamento · Feito')).toBeVisible();
    await expect(main(page).getByText('Cadastrar quem atende · Feito')).toBeVisible();
    await abrir(page, 'profissional');
    expect(await main(page).innerText()).not.toMatch(/com |passos|Página do salão|agenda\.exemplo/);
    await abrir(page, 'truncado');
    const texto = await main(page).innerText();
    expect(texto).toContain('pelo menos 199 atendimentos');
    expect(texto).not.toMatch(/Mais \d|Nenhum outro atendimento hoje/);
  });
});

test.describe('V-9: teclado', () => {
  for (const [vista, esperado] of [
    ['meio', ['Ir para Serviços', 'Definir a jornada', 'Nova reserva', 'Ver agenda', 'https://agenda.exemplo.com.br/studio-aurora', 'Copiar link']],
    ['terminou', ['Nova reserva', 'Ver agenda', 'Marcar na agenda', 'Minha jornada', ENDERECO, 'Copiar link']],
    ['pronto', [
      'Nova reserva', 'Ver agenda', 'Maria Souza', 'Lúcia Prado', 'Joana Lima', 'cliente removida', 'Renata Alves', 'Minha jornada',
      ENDERECO, 'Copiar link', 'Completar o perfil', 'Informar o horário de funcionamento', 'Adicionar fotos',
    ]],
  ] as const) {
    test(`${vista}: ordem de Tab igual à visual, com anel de 3 px`, async ({ page }) => {
      await abrir(page, vista);
      await expect(page.getByRole('button', { name: 'Copiar link' })).toBeVisible();
      await main(page).evaluate((m) => {
        for (const e of m.querySelectorAll<HTMLElement>('a, button')) e.dataset.e2eChave = `main:${e.textContent}`;
      });
      const noMain = (await percorrerComTab(page)).filter((p) => p.chave.startsWith('main:'));
      expect(noMain.map((p) => p.chave.slice(5))).toEqual(esperado);
      for (const p of noMain) expect([p.outlineStyle, p.outlineWidth], p.chave).toEqual(['solid', 3]);
    });
  }
});

test.describe('CA-19, V-11, V-12: copiar o endereço', () => {
  test('com permissão copia o endereço exato e anuncia; o foco fica no botão', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await abrir(page, 'completo');
    const botao = page.getByRole('button', { name: 'Copiar link' });
    await botao.focus();
    await page.keyboard.press('Enter');
    await expect(main(page).getByRole('status')).toHaveText('Link copiado.');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(ENDERECO);
    await expect(botao).toBeFocused();
    await analisarComAxe(page, 'link copiado');
  });

  test('negada: anuncia a falha e o endereço continua selecionável', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('NotAllowedError')) } });
    });
    await abrir(page, 'completo');
    await page.getByRole('button', { name: 'Copiar link' }).click();
    await expect(main(page).getByRole('status')).toHaveText('Não foi possível copiar. Selecione o endereço e copie.');
    const link = main(page).getByRole('link', { name: ENDERECO });
    expect(await link.evaluate((e) => getComputedStyle(e).userSelect)).not.toBe('none');
    await semRolagemHorizontal(page, 'falha ao copiar');
    await analisarComAxe(page, 'falha ao copiar');
  });

  test('o botão entra sem deslocar o conteúdo abaixo', async ({ page, browser, baseURL }) => {
    const posicao = (p: Page) => p.locator('#titulo-opcionais').evaluate((e) => e.getBoundingClientRect().top + window.scrollY);
    await abrir(page, 'pronto');
    await expect(page.getByRole('button', { name: 'Copiar link' })).toBeVisible();
    const semJs = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 375, height: 812 }, isMobile: true, baseURL });
    try {
      const outra = await semJs.newPage();
      await outra.goto('/dev/painel?vista=pronto');
      const antes = (await outra.locator('#titulo-opcionais').boundingBox())!.y;
      expect(Math.abs(antes - (await posicao(page)))).toBeLessThan(1);
    } finally {
      await semJs.close();
    }
  });
});
