import { expect, test, type Page } from '@playwright/test';

import { analisarComAxe, marcarInterativos, percorrerComTab, semRolagemHorizontal } from './suporte/vitrine';

// D-058 (remarcar pelo link) em /dev/remarcar, sem banco: critérios visuais 1 a 11 do web-design §11.

const VISTAS = [
  '', 'conferencia', 'sem-mudanca', 'sucesso', 'prazo', 'limite-diario', 'so-consulta', 'invalido', 'limitado',
  'tomado', 'tomado-sem-horario', 'mudou', 'falha', 'semana-vazia',
] as const;

async function abrir(page: Page, busca = '') {
  const r = await page.goto(`/dev/remarcar${busca}`);
  if (r?.status() !== 200) {
    throw new Error(`/dev/remarcar respondeu ${r?.status()}: ligue VITRINE_COMPONENTES=true ou libere a porta do E2E (E2E_PORT, padrão 3000).`);
  }
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

const regua = (page: Page) => page.getByRole('list', { name: /^Escolha o novo dia/ });

for (const vista of VISTAS) {
  test(`vista ${vista || 'padrão'}: um h1, axe, sem rolagem horizontal em 375 e 1280, alvos de 44 px`, async ({ page }) => {
    for (const largura of [375, 1280]) {
      await page.setViewportSize({ width: largura, height: 812 });
      for (const extra of ['', '&servicos=3&nomes=longos', '&telefone=nao']) {
        const busca = `?${vista ? `vista=${vista}` : 'x=1'}${extra}`;
        await abrir(page, busca);
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
        await semRolagemHorizontal(page, `${busca} em ${largura}`);
        const niveis = await page.locator('main :is(h1,h2,h3,h4)').evaluateAll((hs) => hs.map((h) => Number(h.tagName[1])));
        niveis.forEach((n, i) => expect(n - (niveis[i - 1] ?? 0), `títulos ${niveis} em ${busca}`).toBeLessThanOrEqual(1));
        const main = page.locator('main');
        const baixos = await main.locator('a, button').evaluateAll((es) =>
          es.filter((e) => e.getBoundingClientRect().height < 43.9).map((e) => e.textContent),
        );
        expect(baixos, `alvos menores que 44 px em ${busca}`).toEqual([]);
        expect(await main.innerText()).not.toMatch(/R\$/);
        const conteudo = await main.locator('h1').evaluate((h) => h.closest('[class*="tela"]')!.getBoundingClientRect().width);
        expect(conteudo).toBeLessThanOrEqual(640.5);
        if (largura === 375 || extra !== '') await analisarComAxe(page, `${busca} em ${largura}`);
      }
    }
  });
}

test('criterio 1: em 375×812, um serviço, o topo dos dias fica em até 640 px', async ({ page }) => {
  await abrir(page);
  expect((await regua(page).boundingBox())!.y).toBeLessThanOrEqual(640);
});

test('criterio 2: quatro ações do link ao sucesso; o foco vai para o resultado', async ({ page }) => {
  await abrir(page);
  await regua(page).getByRole('link').last().click();
  await expect(page).toHaveURL(/\?data=\d{4}-\d{2}-\d{2}#remarcar$/);
  await page.getByRole('group', { name: 'Horários de Bia' }).getByRole('radio', { name: '14:00' }).check();
  await page.getByRole('button', { name: 'Conferir mudança' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Confira a mudança' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Novo agendamento' })).toContainText('Bia');
  await page.getByRole('button', { name: 'Confirmar novo horário' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Plim, marcado!', exact: true })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Seu dia' })).toContainText('14:00');
  await expect.poll(() => page.evaluate(() => document.activeElement?.textContent)).toContain('Seu horário foi remarcado.');
});

test('criterio 4: antes e depois empilhados em 375 px e lado a lado em 1280 px', async ({ page }) => {
  await abrir(page, '?vista=conferencia&servicos=3');
  const topos = async () => {
    const a = (await page.getByRole('heading', { name: /^Antes: / }).boundingBox())!;
    const d = (await page.getByRole('heading', { name: /^Depois: / }).boundingBox())!;
    return { a, d };
  };
  const m = await topos();
  expect(m.d.y).toBeGreaterThan(m.a.y + m.a.height);
  const botao = (await page.getByRole('button', { name: 'Confirmar novo horário' }).boundingBox())!;
  expect(botao.width).toBeGreaterThan(300);
  await page.setViewportSize({ width: 1280, height: 900 });
  const g = await topos();
  expect(Math.abs(g.d.y - g.a.y)).toBeLessThan(1);
  expect(g.d.x).toBeGreaterThan(g.a.x + 100);
});

test('criterio 7: link inválido e limitado não mostram o salão no cabeçalho', async ({ page }) => {
  for (const vista of ['invalido', 'limitado']) {
    await abrir(page, `?vista=${vista}`);
    await expect(page.getByRole('banner')).not.toContainText('Studio Bela');
  }
  await abrir(page);
  await expect(page.getByRole('banner')).toContainText('Studio Bela');
});

test('criterio 10: só com o teclado, cada parada tem foco visível', async ({ page }) => {
  for (const busca of ['', '?vista=conferencia', '?vista=prazo']) {
    await abrir(page, busca);
    const esperadas = await marcarInterativos(page);
    const paradas = await percorrerComTab(page);
    expect(new Set(paradas.map((p) => p.chave))).toEqual(new Set([...esperadas, ...paradas.map((p) => p.chave)]));
    expect(paradas.length).toBeGreaterThanOrEqual(esperadas.length);
    for (const p of paradas) expect(p.outlineWidth, p.chave).toBeGreaterThan(0);
  }
  await abrir(page);
  await regua(page).getByRole('link').last().focus();
  await page.keyboard.press('Enter');
  await page.getByRole('radio').first().focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.getByRole('button', { name: 'Conferir mudança' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Confirmar novo horário' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Plim, marcado!' })).toBeVisible();
});
