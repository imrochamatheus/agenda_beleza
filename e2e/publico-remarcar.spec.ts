import { expect, test, type Page } from '@playwright/test';

import { CREDENCIAIS_DEMO } from '../prisma/seed/dados';
import { SLUG_E2E_REMARCAR as SLUG } from '../prisma/seed/complemento-e2e';
import { ocuparHorario, reservasDoTelefone } from './suporte/fixtures';
import { criarVisitaComLink, instante, remarcacoesDaVisita, suspender } from './suporte/link-remarcacao';
import { dataBr, diaFuturo, radioDoHorario, verificarTela } from './suporte/publico';
import { semRolagemHorizontal } from './suporte/vitrine';

// D-058 com banco: remarcar pelo link individual. Cada teste cria a sua visita, em dias só dele; o último suspende
// o salão (os testes do arquivo rodam em série).

const dia = (n: number) => diaFuturo({ de: n, ate: n });
const PLIM = { level: 1, name: 'Plim, marcado!', exact: true } as const;

async function abrir(page: Page, caminho: string) {
  expect((await page.goto(caminho))?.status()).toBe(200);
}

async function itensDe(e164: string) {
  const [r, ...outras] = await reservasDoTelefone(SLUG, e164);
  expect(outras).toEqual([]);
  return r.itens.map((i) => [i.servico, i.profissional, i.inicio.toISOString(), i.status]);
}

async function escolher(page: Page, profissional: string, hora: string, botao: 'Continuar' | 'Conferir mudança') {
  await radioDoHorario(page, profissional, hora).check();
  await page.getByRole('button', { name: botao, exact: true }).click();
}

const confirmar = (page: Page) => page.getByRole('button', { name: 'Confirmar novo horário' }).click();

test('um serviço: quatro ações até "Plim, marcado!", o link reaberto mostra o novo horário e o painel, a marca', async ({ page }) => {
  const v = await criarVisitaComLink(SLUG, dia(10), [{ servico: 'Corte', profissional: 'Ana', hora: '09:00' }]);
  await abrir(page, v.caminho);
  await expect(page.getByRole('heading', { level: 1, name: 'Seu agendamento' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Agendamento atual' })).toContainText(/09:00.*Corte.*Ana/s);
  await verificarTela(page, 'link aberto');

  const link = page.getByRole('list', { name: /^Escolha o novo dia/ }).getByRole('link').last();
  const novoDia = new URL((await link.getAttribute('href'))!, page.url()).searchParams.get('data')!;
  await link.click();
  await expect(page).toHaveURL(new RegExp(`data=${novoDia}#remarcar$`));
  await verificarTela(page, 'horários');
  await escolher(page, 'Bia', '10:00', 'Conferir mudança');
  await expect(page.getByRole('heading', { level: 2, name: 'Confira a mudança' })).toBeVisible();
  await verificarTela(page, 'conferência');
  await confirmar(page);
  await expect(page.getByRole('heading', PLIM)).toBeVisible();
  await verificarTela(page, 'sucesso');
  expect(await itensDe(v.e164)).toEqual([['Corte', 'Bia', instante(novoDia, '10:00').toISOString(), 'confirmado']]);

  await abrir(page, v.caminho);
  await expect(page.getByRole('list', { name: 'Agendamento atual' })).toContainText(/10:00.*Corte.*Bia/s);
  await expect(page.getByRole('main')).toContainText(dataBr(novoDia));

  // CA-19: a equipe vê a marca na grade e a data na reserva.
  await page.goto('/entrar');
  await page.getByRole('textbox', { name: /E-mail/ }).fill(`gestor@${SLUG}.example`);
  await page.getByLabel(/^Senha/).fill(CREDENCIAIS_DEMO.senha);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/painel/);
  await page.goto(`/painel/agenda?data=${novoDia}`);
  await page.getByRole('link', { name: /Remarcado pelo link\. 10:00–11:00 Cliente do Link/ }).click();
  await expect(page.getByText(/^Remarcado pelo link em \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}$/)).toBeVisible();
});

test('dois serviços: um horário por serviço, no mesmo dia novo', async ({ page }) => {
  const v = await criarVisitaComLink(SLUG, dia(12), [
    { servico: 'Escova', profissional: 'Ana', hora: '09:00' },
    { servico: 'Manicure', profissional: 'Duda', hora: '10:00' },
  ]);
  const novo = dia(13);
  await abrir(page, `${v.caminho}?data=${novo}`);
  await escolher(page, 'Bia', '14:00', 'Continuar');
  await escolher(page, 'Duda', '15:00', 'Conferir mudança');
  await expect(page.getByRole('list', { name: 'Novo agendamento' })).toContainText(/14:00.*Escova.*Bia.*15:00.*Manicure.*Duda/s);
  expect((await itensDe(v.e164))[0][2]).toBe(instante(dia(12), '09:00').toISOString());
  await confirmar(page);
  await expect(page.getByRole('heading', PLIM)).toBeVisible();
  expect(await itensDe(v.e164)).toEqual([
    ['Escova', 'Bia', instante(novo, '14:00').toISOString(), 'confirmado'],
    ['Manicure', 'Duda', instante(novo, '15:00').toISOString(), 'confirmado'],
  ]);
});

/** CA-12: outra pessoa fica com o horário entre a conferência e o envio; a visita só muda na nova escolha. */
async function tomado(page: Page, base: number, comJs: boolean) {
  const v = await criarVisitaComLink(SLUG, dia(base), [{ servico: 'Corte', profissional: 'Ana', hora: '09:00' }]);
  const novo = dia(base + 1);
  await abrir(page, `${v.caminho}?data=${novo}`);
  await escolher(page, 'Bia', '10:00', 'Conferir mudança');
  await expect(page.getByRole('heading', { level: 2, name: 'Confira a mudança' })).toBeVisible();
  const url = page.url();
  await ocuparHorario(SLUG, 'Bia', instante(novo, '10:00'), 60, 'Corte');
  const antes = await itensDe(v.e164);
  await confirmar(page);
  await expect(page.getByRole('heading', { level: 2, name: 'Escolha outro horário' })).toBeVisible();
  await expect(page.getByText('O horário das 10:00 de Corte com Bia não está mais livre. Seu agendamento continua como estava.')).toBeVisible();
  expect(page.url()).toBe(url);
  expect(await itensDe(v.e164)).toEqual(antes);
  await expect(radioDoHorario(page, 'Bia', '10:00')).toHaveCount(0);
  // O axe precisa de JavaScript; sem ele, só a rolagem.
  await (comJs ? verificarTela : semRolagemHorizontal)(page, 'horário tomado');
  await escolher(page, 'Bia', '11:00', 'Conferir mudança');
  await expect(page.getByRole('heading', { level: 2, name: 'Confira a mudança' })).toBeVisible();
  await confirmar(page);
  await expect(page.getByRole('heading', PLIM)).toBeVisible();
  expect(await itensDe(v.e164)).toEqual([['Corte', 'Bia', instante(novo, '11:00').toISOString(), 'confirmado']]);
}

test('horário tomado entre a escolha e o envio', async ({ page }) => tomado(page, 15, true));

test.describe('sem JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('horário tomado entre a escolha e o envio', async ({ page }) => tomado(page, 18, false));
});

test('duplo envio: as duas respostas são o sucesso e a mudança é gravada uma vez', async ({ page, context }) => {
  const v = await criarVisitaComLink(SLUG, dia(21), [{ servico: 'Corte', profissional: 'Ana', hora: '09:00' }]);
  await abrir(page, `${v.caminho}?data=${dia(22)}`);
  await escolher(page, 'Bia', '10:00', 'Conferir mudança');
  await expect(page.getByRole('heading', { level: 2, name: 'Confira a mudança' })).toBeVisible();
  const outra = await context.newPage();
  await abrir(outra, page.url());
  await Promise.all([confirmar(page), confirmar(outra)]);
  await expect(page.getByRole('heading', PLIM)).toBeVisible();
  await expect(outra.getByRole('heading', PLIM)).toBeVisible();
  expect(await remarcacoesDaVisita(v.reservaId)).toBe(1);
});

test('aba antiga: não desfaz a mudança feita na outra; mostra como está agora', async ({ page, context }) => {
  const v = await criarVisitaComLink(SLUG, dia(24), [{ servico: 'Corte', profissional: 'Ana', hora: '09:00' }]);
  await abrir(page, `${v.caminho}?data=${dia(25)}`);
  await escolher(page, 'Bia', '10:00', 'Conferir mudança');
  await expect(page.getByRole('heading', { level: 2, name: 'Confira a mudança' })).toBeVisible();
  const outra = await context.newPage();
  await abrir(outra, `${v.caminho}?data=${dia(25)}`);
  await escolher(outra, 'Ana', '16:00', 'Conferir mudança');
  await confirmar(outra);
  await expect(outra.getByRole('heading', PLIM)).toBeVisible();

  await confirmar(page);
  await expect(page.getByText('Seu agendamento mudou depois que você abriu esta página. Veja como está agora.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Agendamento atual' })).toContainText(/16:00.*Ana/s);
  expect(await itensDe(v.e164)).toEqual([['Corte', 'Ana', instante(dia(25), '16:00').toISOString(), 'confirmado']]);
});

test('salão suspenso: o link mostra o agendamento, sem escolha de dia, e uma conferência já aberta não grava', async ({ page }) => {
  const v = await criarVisitaComLink(SLUG, dia(27), [{ servico: 'Corte', profissional: 'Ana', hora: '09:00' }]);
  await abrir(page, `${v.caminho}?data=${dia(28)}`);
  await escolher(page, 'Bia', '10:00', 'Conferir mudança');
  await expect(page.getByRole('heading', { level: 2, name: 'Confira a mudança' })).toBeVisible();
  const texto = page.getByText('Não dá para mudar este agendamento por aqui. Para mudar ou cancelar, fale com o salão.');
  await suspender(v.salaoId, true);
  try {
    await confirmar(page);
    await expect(texto).toBeVisible();
    await abrir(page, v.caminho);
    await expect(texto).toBeVisible();
    await expect(page.getByRole('list', { name: 'Agendamento atual' })).toContainText(/09:00.*Corte/s);
    await expect(page.getByRole('list', { name: /^Escolha o novo dia/ })).toHaveCount(0);
    await verificarTela(page, 'salão suspenso');
  } finally {
    await suspender(v.salaoId, false);
  }
  expect(await remarcacoesDaVisita(v.reservaId)).toBe(0);
});
