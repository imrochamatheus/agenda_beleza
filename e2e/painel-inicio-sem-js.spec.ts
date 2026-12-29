import { expect, test } from '@playwright/test';

// D-054 CA-19 e V-11: sem JavaScript, todo o conteúdo e os links da tela inicial funcionam e não há botão inerte.

test.use({ javaScriptEnabled: false });

test('CA-19: conteúdo completo, endereço como link e nenhum "Copiar link" no HTML', async ({ page, request }) => {
  await page.goto('/dev/painel');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 2 })).toHaveText(['Hoje', 'Página do salão', 'Quando puder']);
  await expect(main.getByRole('link', { name: 'https://agenda.exemplo.com.br/studio-aurora' })).toBeVisible();
  await expect(main.getByRole('button')).toHaveCount(0);
  const html = await (await request.get('/dev/painel')).text();
  expect(html.slice(html.indexOf('<main'), html.indexOf('</main>'))).not.toContain('Copiar link');
});

test('CA-19: abrir um atendimento, a agenda do dia e a nova reserva', async ({ page }) => {
  await page.goto('/dev/painel');
  await page.getByRole('link', { name: 'Maria Souza' }).click();
  await expect(page).toHaveURL(/reserva=demo-r1#item-demo-r1-i1$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Reserva' })).toBeVisible();
  await page.goto('/dev/painel');
  await page.getByRole('link', { name: 'Ver agenda' }).click();
  await expect(page).toHaveURL(/\/dev\/agenda\?data=2026-12-28&visao=dia$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Agenda' })).toBeVisible();
  await page.goto('/dev/painel');
  await page.getByRole('link', { name: 'Nova reserva' }).click();
  await expect(page).toHaveURL(/\/dev\/reserva-nova\?data=2026-12-28$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
