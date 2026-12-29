import { expect, test } from '@playwright/test';

import { analisarComAxe, semRolagemHorizontal } from './suporte/vitrine';

// D-059 (tester): os três cartões com texto novo em 375×812, sem banco. Sem JavaScript, o caminho até a
// assinatura continua inteiro; pelo teclado, o link da faixa é alcançável, tem foco visível e abre com Enter.

const TELAS = [
  ['/dev/aviso-plano?estado=sem_assinatura', 'Informe o meio de pagamento para receber reservas.'],
  ['/dev/painel?vista=novo', 'As reservas abrem quando a assinatura é ativada.'],
  ['/dev/assinatura?situacao=sem_assinatura', 'O agendamento fica indisponível até a assinatura ser ativada.'],
] as const;

test.describe('sem JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  for (const [url, texto] of TELAS) {
    test(`${url}: texto e caminho para assinar`, async ({ page }) => {
      expect((await page.goto(url))?.status()).toBe(200);
      await expect(page.getByText(texto).first()).toBeVisible();
      if (url.startsWith('/dev/assinatura')) await expect(page.getByRole('button', { name: 'Assinar' })).toBeEnabled();
      else await expect(page.getByRole('link', { name: 'Assinar agora' })).toHaveAttribute('href', '/painel/assinatura');
    });
  }
});

for (const [url, texto] of TELAS) {
  test(`${url}: axe e rolagem em 375 e 320 px`, async ({ page }) => {
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 812 });
      await page.goto(url);
      await expect(page.getByText(texto).first()).toBeVisible();
      await semRolagemHorizontal(page, `${url} em ${width}`);
    }
    await analisarComAxe(page, url);
  });
}

test('teclado: "Assinar agora" recebe foco visível e abre a assinatura com Enter', async ({ page }) => {
  await page.goto('/dev/painel?vista=novo');
  const link = page.getByRole('link', { name: 'Assinar agora' });
  for (let i = 0; i < 30 && !(await link.evaluate((e) => e === document.activeElement)); i += 1) await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
  const anel = await link.evaluate((e) => [getComputedStyle(e).outlineStyle, getComputedStyle(e).outlineWidth]);
  expect(anel).toEqual(['solid', '3px']);
  const pedido = page.waitForRequest((r) => new URL(r.url()).pathname === '/painel/assinatura');
  await page.keyboard.press('Enter');
  await pedido;
});
