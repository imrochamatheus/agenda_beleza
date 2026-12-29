import { expect, test } from '@playwright/test';

import { siteConfig } from '../src/lib/site';

// D-053 CA-26 e R2-CA-3: a página inicial não depende de JavaScript.
test.use({ javaScriptEnabled: false });

test('conteúdo visível, dúvidas por clique e teclado, links funcionando', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: siteConfig.inicio.titulo })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(8);
  for (const titulo of await page.getByRole('heading', { level: 2 }).all()) await expect(titulo).toBeVisible();
  await expect(page.getByRole('img', { name: /^Exemplo d/ })).toHaveCount(2);
  await expect(page.getByRole('link', { name: siteConfig.name, exact: true })).toHaveCount(2);
  await expect(page.locator('#duvidas img')).toBeVisible();

  const duvidas = page.locator('#duvidas');
  const primeira = duvidas.getByText('usam o navegador do celular', { exact: false });
  await expect(primeira).toBeHidden();
  await duvidas.getByText('Preciso instalar alguma coisa?').click();
  await expect(primeira).toBeVisible();

  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(duvidas.getByText('deixa os dados de contato', { exact: false })).toBeVisible();

  await page.getByRole('link', { name: 'Dúvidas', exact: true }).click();
  await expect(page).toHaveURL(/#duvidas$/);
  await page.getByRole('link', { name: 'Criar minha conta' }).first().click();
  await expect(page).toHaveURL(/\/cadastro$/);
});
