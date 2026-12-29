import { expect, test, type Page } from '@playwright/test';

import { analisarComAxe, semRolagemHorizontal } from './suporte/vitrine';

// D-028 CA-4, CA-7, CA-8, CA-12 e D-050 CA-32/CA-36 e critérios 3, 4, 17–19: agenda da equipe em /dev/agenda
// (mesmos componentes da página real, dados em memória relativos a hoje, sem banco), viewport 375×812: sem rolagem
// horizontal, axe 4.14.0 sem violações e navegação só com o teclado. Cada bloco é um ITEM (status no masculino) e
// leva ao detalhe com a âncora do item. "Terça" fixa (02/03/2027) para as faixas de fundo.

const TERCA = '2027-03-02';

async function abrir(page: Page, busca = '') {
  const resposta = await page.goto(`/dev/agenda${busca}`);
  if (resposta?.status() !== 200) {
    throw new Error(`/dev/agenda respondeu ${resposta?.status()}: ligue VITRINE_COMPONENTES=true ou libere a porta do E2E (E2E_PORT, padrão 3000).`);
  }
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

type Focado = { tag: string; id: string; texto: string; outline: number; estilo: string };

const focado = (page: Page): Promise<Focado> =>
  page.evaluate(() => {
    const e = document.activeElement as HTMLElement;
    const s = getComputedStyle(e);
    return { tag: e.tagName, id: e.id, texto: (e.textContent ?? '').trim(), outline: parseFloat(s.outlineWidth), estilo: s.outlineStyle };
  });

/** Tab até o predicado valer; confere o foco visível em cada parada. */
async function tabAte(page: Page, alvo: (f: Focado) => boolean, limite = 80): Promise<Focado> {
  for (let i = 0; i < limite; i += 1) {
    await page.keyboard.press('Tab');
    const f = await focado(page);
    if (f.tag !== 'BODY') {
      expect(f.estilo, `foco visível em ${f.tag}#${f.id} "${f.texto}"`).not.toBe('none');
      expect(f.outline, `contorno de foco em ${f.tag}#${f.id}`).toBeGreaterThan(0);
    }
    if (alvo(f)) return f;
  }
  throw new Error('elemento não alcançado por Tab');
}

test.describe('CA-4: 375×812 sem rolagem horizontal e sem violações do axe', () => {
  for (const [nome, busca] of [
    ['dia', ''],
    ['dia com filtro', '?profissional=demo-ana'],
    ['semana', '?visao=semana'],
    ['detalhe', '?reserva=demo-r2'],
    ['detalhe anonimizada', '?reserva=demo-r5'],
    ['detalhe com 3 itens', '?reserva=demo-r9'],
    ['semana com a reserva de 3 itens', '?visao=semana&profissional=demo-bia'],
    ['faixas de fundo (terça)', `?data=${TERCA}`],
  ] as const) {
    test(nome, async ({ page }) => {
      await abrir(page, busca);
      await semRolagemHorizontal(page, `/dev/agenda${busca}`);
      await analisarComAxe(page, `/dev/agenda${busca}`);
    });
  }
});

test.describe('CA-7, CA-8: faixas de fundo com texto, distintas entre si', () => {
  test('salão 08–19 e jornada 09–12/14–18: "Fora do funcionamento" e "Fora da jornada"', async ({ page }) => {
    await abrir(page, `?data=${TERCA}&profissional=demo-ana`);
    await expect(page.getByText('Fora do funcionamento 00:00–08:00')).toBeVisible();
    await expect(page.getByText('Fora do funcionamento 19:00–24:00')).toBeVisible();
    await expect(page.getByText('Fora da jornada 08:00–09:00')).toBeVisible();
    await expect(page.getByText('Fora da jornada 12:00–14:00')).toBeVisible();
    await expect(page.getByText('Fora da jornada 18:00–19:00')).toBeVisible();
    const fundos = await page.evaluate(() => {
      const f = (t: string) => {
        const e = [...document.querySelectorAll('span')].find((s) => s.textContent?.startsWith(t))!.parentElement!;
        return getComputedStyle(e).backgroundImage;
      };
      return [f('Fora do funcionamento'), f('Fora da jornada')];
    });
    expect(fundos[0]).not.toBe(fundos[1]);
  });

  test('domingo: salão fechado o dia inteiro, com aviso e faixa', async ({ page }) => {
    await abrir(page, '?data=2027-03-07&profissional=demo-ana');
    await expect(page.getByText('Salão fechado neste dia.')).toBeVisible();
    await expect(page.getByText('Fora do funcionamento 00:00–24:00')).toBeVisible();
  });
});

test.describe('CA-12: status por texto', () => {
  test('cada item do dia mostra o rótulo do status do ITEM, no masculino', async ({ page }) => {
    await abrir(page);
    for (const [item, rotulo] of [
      ['demo-r1-i1', 'Confirmado'],
      ['demo-r2-i1', 'Concluído'],
      ['demo-r2-i2', 'Cancelado'],
      ['demo-r4-i1', 'Cancelado'],
      ['demo-r5-i1', 'Não compareceu'],
    ] as const) {
      await expect(page.locator(`a[data-item="${item}"]`)).toContainText(rotulo);
    }
    await expect(page.locator('a[data-item="demo-r5-i1"]')).toContainText('cliente removida');
  });
});

test.describe('D-050 CA-32: a reserva de 3 serviços em 3 profissionais', () => {
  test('3 blocos (Ana, Bia, Carla) com "n de 3", altura pela duração do item e todos levando ao mesmo detalhe', async ({ page }) => {
    await abrir(page);
    const blocos = page.locator('a[data-item^="demo-r9-"]');
    await expect(blocos).toHaveCount(3);
    const dados = await blocos.evaluateAll((els) =>
      els.map((e) => ({
        item: e.getAttribute('data-item'),
        href: e.getAttribute('href'),
        texto: (e as HTMLElement).innerText.replace(/\s+/g, ' '),
        altura: e.getBoundingClientRect().height,
        coluna: e.closest('section')?.querySelector('h3')?.textContent ?? null,
      })),
    );
    dados.sort((a, b) => a.item!.localeCompare(b.item!));
    expect(dados.map((d) => d.href)).toEqual([1, 2, 3].map((n) => `/dev/agenda?reserva=demo-r9#item-demo-r9-i${n}`));
    expect(dados.map((d) => d.texto)).toEqual([
      expect.stringMatching(/11:00–11:30 Lúcia Prado · Escova · Confirmado · 1 de 3/),
      expect.stringMatching(/11:30–12:10 Lúcia Prado · Hidratação · Confirmado · 2 de 3/),
      expect.stringMatching(/12:30–13:15 Lúcia Prado · Manicure · Confirmado · Encaixe · 3 de 3/),
    ]);
    // Altura = duração do item × 0,1 rem (16 px por rem): 30, 40 e 45 min.
    expect(dados.map((d) => Math.round(d.altura))).toEqual([48, 64, 72]);
    expect(dados.map((d) => d.coluna)).toEqual([
      expect.stringMatching(/^Ana/),
      expect.stringMatching(/^Bia/),
      expect.stringMatching(/^Carla/),
    ]);
    await expect(page.getByRole('link', { name: /serviço 2 de 3 do agendamento/ })).toHaveCount(1);
  });

  test('detalhe: 3 paradas por horário, com profissional, status e "Encaixe"; dl sem Profissional/Início/Fim', async ({ page }) => {
    await abrir(page, '?reserva=demo-r9');
    await expect(page.getByRole('term')).toHaveText(['Cliente', 'Telefone', 'Data', 'Situação', 'Origem']);
    const itens = page.getByRole('list', { name: 'Serviços da reserva' }).locator(':scope > li');
    await expect(itens).toHaveCount(3);
    await expect(itens.nth(0)).toContainText('Escova');
    await expect(itens.nth(0)).toContainText('Ana Demonstração');
    await expect(itens.nth(1)).toContainText('Hidratação');
    await expect(itens.nth(2)).toContainText('Encaixe');
    for (const n of [1, 2, 3]) await expect(page.locator(`li#item-demo-r9-i${n}`)).toHaveCount(1);
  });
});

test.describe('CA-4: teclado', () => {
  test('Tab chega a "Próximo dia" e Enter navega; depois chega à reserva e Enter abre o detalhe e o link de volta', async ({ page }) => {
    await abrir(page);
    await tabAte(page, (f) => f.tag === 'A' && f.texto === 'Próximo dia');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/data=\d{4}-\d{2}-\d{2}&visao=dia$/);
    await abrir(page);
    await tabAte(page, (f) => f.tag === 'A' && f.texto === 'Hoje');
    await tabAte(page, (f) => f.tag === 'A' && f.texto === 'Semana');
    await tabAte(page, (f) => f.tag === 'SELECT');
    await tabAte(page, (f) => f.tag === 'BUTTON' && f.texto === 'Filtrar');
    const f = await tabAte(page, (x) => x.tag === 'A' && /Maria Souza/.test(x.texto));
    expect(f.texto).toContain('Confirmado');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/reserva=demo-r1#item-demo-r1-i1$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Reserva' })).toBeVisible();
    await expect(page.getByText('(11) 98765-4321')).toBeVisible();
    await tabAte(page, (x) => x.tag === 'A' && x.texto === 'Voltar para a agenda');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Agenda' })).toBeVisible();
  });

  test('o filtro por profissional funciona pelo teclado (select + Enter)', async ({ page }) => {
    await abrir(page);
    await tabAte(page, (f) => f.tag === 'SELECT');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/profissional=demo-ana/);
    await expect(page.getByRole('heading', { level: 3, name: 'Bia Demonstração' })).toHaveCount(0);
  });
});

test.describe('D-058: marca "Remarcado pelo link"', () => {
  test('a seta não muda altura nem topo do bloco, não encosta no triângulo e o leitor ouve o texto', async ({ page }) => {
    await abrir(page);
    await expect(page.getByRole('link', { name: /^Remarcado pelo link\. 16:00–17:00 Paula Encaixe/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Falha ao enviar mensagem\. Remarcado pelo link\. 10:00–11:00 Maria Souza/ })).toBeVisible();
    const m = await page.evaluate(() => {
      const caixa = (id: string) => document.querySelector(`a[data-item="${id}"]`)!;
      const medir = (id: string) => {
        const r = caixa(id).getBoundingClientRect();
        return [r.top, r.height];
      };
      const ids = ['demo-r1-i1', 'demo-r3-i1'];
      const com = ids.map(medir);
      const [triangulo, seta] = [...caixa('demo-r1-i1').querySelectorAll('svg')].map((x) => x.getBoundingClientRect());
      const traco = getComputedStyle(caixa('demo-r3-i1').querySelector('svg')!).stroke;
      const cor = getComputedStyle(caixa('demo-r3-i1')).color;
      for (const id of ids) {
        caixa(id).querySelector('[data-marca="link"]')!.remove();
        caixa(id).className = caixa(id).className.replace(/\S*(comDuasMarcas|comFalha)\S*/g, '');
      }
      return { com, sem: ids.map(medir), folga: triangulo.left - seta.right, larguras: [seta.width, seta.height], traco, cor };
    });
    expect(m.com).toEqual(m.sem);
    expect(m.folga).toBeGreaterThanOrEqual(0);
    expect(m.larguras).toEqual([18, 18]);
    expect(m.traco).toBe(m.cor);
  });

  test('semana: texto visível; detalhe: linha própria', async ({ page }) => {
    await abrir(page, '?visao=semana');
    await expect(page.getByText('Remarcado pelo link', { exact: true }).first()).toBeVisible();
    await semRolagemHorizontal(page, 'semana com a marca');
    await analisarComAxe(page, 'semana com a marca');
    await abrir(page, '?reserva=demo-r3');
    await expect(page.getByText(/^Remarcado pelo link em \d{2}\/\d{2}\/\d{4} às 18:42$/)).toBeVisible();
    await analisarComAxe(page, 'detalhe com a marca');
  });
});
