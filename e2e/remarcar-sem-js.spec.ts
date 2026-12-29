import { expect, test } from '@playwright/test';

import { semRolagemHorizontal } from './suporte/vitrine';

// D-058 sem JavaScript em /dev/remarcar: passos GET e o envio por POST, com a tela seguinte na resposta.

test.use({ javaScriptEnabled: false });

test('dia, horário, conferência com "Alterar" e confirmação', async ({ page }) => {
  expect((await page.goto('/dev/remarcar'))?.status()).toBe(200);
  await page.getByRole('list', { name: /^Escolha o novo dia/ }).getByRole('link').last().click();
  await page.getByRole('button', { name: 'Conferir mudança' }).click();
  await expect(page.getByRole('status')).toContainText('Escolha um horário para Escova.');
  await page.getByRole('group', { name: 'Horários de Ana' }).getByRole('radio', { name: '15:00' }).check();
  await page.getByRole('button', { name: 'Conferir mudança' }).click();
  await page.getByRole('link', { name: 'Alterar Escova (15:00 com Ana)' }).click();
  await expect(page.getByRole('radio', { name: '15:00' }).first()).toBeChecked();
  await page.getByRole('group', { name: 'Horários de Ana' }).getByRole('radio', { name: '16:00' }).check();
  await page.getByRole('button', { name: 'Conferir mudança' }).click();
  await semRolagemHorizontal(page, 'conferência sem JS');
  await page.getByRole('button', { name: 'Confirmar novo horário' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Plim, marcado!' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Seu dia' })).toContainText('16:00');
});

test('tomado: o formulário leva de volta à conferência; "Manter como está" volta ao começo', async ({ page }) => {
  await page.goto('/dev/remarcar?vista=tomado');
  await page.getByRole('group', { name: 'Horários de Bia' }).getByRole('radio', { name: '11:00' }).check();
  await page.getByRole('button', { name: 'Conferir mudança' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Confira a mudança' })).toBeVisible();
  await page.getByRole('link', { name: 'Manter como está' }).click();
  await expect(page).toHaveURL(/\/dev\/remarcar$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Mudar o horário' })).toBeVisible();
});
