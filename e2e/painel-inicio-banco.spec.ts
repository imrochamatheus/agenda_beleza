import { expect, test, type Page } from '@playwright/test';

import { CREDENCIAIS_DEMO } from '../prisma/seed/dados';
import { origemE2E } from './suporte/ambiente';
import { analisarComAxe, semRolagemHorizontal } from './suporte/vitrine';

// D-054: /painel REAL com login de verdade e o banco do E2E (Studio Aurora, do seed). Só leitura: nenhum teste
// daqui grava além da própria sessão. As contagens do dia dependem da data do seed e não são afirmadas.

async function entrar(page: Page, email: string) {
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(CREDENCIAIS_DEMO.senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/painel$/);
}

test('gestora: o dia, o endereço com o slug atual e "Copiar link" depois da hidratação', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const erros: string[] = [];
  page.on('console', (m) => {
    // O projeto não tem favicon: o 404 que o navegador pede sozinho não é erro da página.
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) erros.push(`${m.text()} ${m.location().url}`);
  });
  page.on('pageerror', (e) => erros.push(e.message));
  await entrar(page, CREDENCIAIS_DEMO.gestorA.email);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: `Olá, ${CREDENCIAIS_DEMO.gestorA.nome}` })).toBeVisible();
  await expect(main.getByRole('region', { name: 'Hoje' })).toBeVisible();
  await expect(main.getByRole('link', { name: 'Minha jornada' })).toBeVisible();
  await expect(main.getByText('A página está aberta para reservas.')).toBeVisible();
  const endereco = `${origemE2E()}/studio-aurora`;
  await expect(main.getByRole('link', { name: endereco })).toHaveAttribute('href', endereco);
  await main.getByRole('button', { name: 'Copiar link' }).click();
  await expect(main.getByRole('status')).toHaveText('Link copiado.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(endereco);
  await analisarComAxe(page, '/painel');
  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 812 });
    await semRolagemHorizontal(page, `/painel em ${width} px`);
  }
  expect(erros).toEqual([]);
  await main.getByRole('link', { name: 'Ver agenda' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Agenda' })).toBeVisible();
});

test('profissional: só o próprio dia, sem endereço nem passos', async ({ page }) => {
  await entrar(page, CREDENCIAIS_DEMO.profissionalA.email);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 2 })).toHaveText(['Hoje']);
  await expect(main.getByRole('link', { name: 'Minha jornada' })).toBeVisible();
  expect(await main.innerText()).not.toMatch(/Página do salão|studio-aurora|com Helena|passos/);
});
