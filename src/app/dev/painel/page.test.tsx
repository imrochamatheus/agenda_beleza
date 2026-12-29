/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { siteConfig } from '@/lib/site';

import { NOMES_DAS_VISTAS } from './demonstracao';
import DemonstracaoPainel, { dynamic, generateMetadata } from './page';

// D-054 T-5: a vitrine renderiza os componentes reais da tela inicial em cada vista (estrutura e semântica).

afterEach(() => {
  vi.unstubAllEnvs();
});

async function renderizar(params: Record<string, string | string[]> = {}) {
  vi.stubEnv('VITRINE_COMPONENTES', 'true');
  cleanup();
  render(await DemonstracaoPainel({ searchParams: Promise.resolve(params) }));
  return screen.getByRole('main');
}
const titulos = (main: HTMLElement) => within(main).getAllByRole('heading').map((h) => `${h.tagName} ${h.textContent}`);
const primarios = (main: HTMLElement) => [...main.querySelectorAll('[class*="primaria"]')].map((e) => e.textContent);

describe('/dev/painel', () => {
  it('force-dynamic; metadados noindex só com a vitrine ligada; desligada → 404 sem ler os parâmetros', async () => {
    expect(dynamic).toBe('force-dynamic');
    vi.stubEnv('VITRINE_COMPONENTES', 'true');
    expect(generateMetadata()).toEqual({ title: `Painel (demonstração) · ${siteConfig.name}`, robots: { index: false, follow: false } });
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VITRINE_COMPONENTES', 'false');
    expect(generateMetadata()).toEqual({});
    const lidos = vi.fn();
    const searchParams = { then: lidos } as unknown as Promise<Record<string, string>>;
    await expect(DemonstracaoPainel({ searchParams })).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
    expect(lidos).not.toHaveBeenCalled();
  });

  it.each(['nao-existe', '', 'toString', '__proto__', ['pronto', 'novo']])('vista inválida (%s) → 404', async (vista) => {
    vi.stubEnv('VITRINE_COMPONENTES', 'true');
    await expect(DemonstracaoPainel({ searchParams: Promise.resolve({ vista }) })).rejects.toMatchObject({
      digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
    });
  });

  it.each(NOMES_DAS_VISTAS)('%s: um h1, "Hoje" sempre, no máximo um botão primário e nenhum preço', async (vista) => {
    const main = await renderizar({ vista });
    expect(within(main).getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(within(main).getByRole('region', { name: 'Hoje' })).toBeTruthy();
    expect(within(main).getByRole('link', { name: 'Ver agenda' })).toBeTruthy();
    expect(primarios(main).length).toBeLessThanOrEqual(1);
    expect(main.textContent).not.toContain('R$');
  });

  it('padrão (pronto): Hoje, Página do salão e Quando puder, nesta ordem; "Nova reserva" primária', async () => {
    const main = await renderizar();
    expect(titulos(main)).toEqual(['H1 Olá, Helena', 'H2 Hoje', 'H2 Página do salão', 'H2 Quando puder']);
    expect(primarios(main)).toEqual(['Nova reserva']);
    const lista = within(main).getByRole('list', { name: 'Próximos atendimentos' });
    expect(within(lista).getAllByRole('link').map((l) => l.textContent)).toEqual([
      'Maria Souza', 'Lúcia Prado', 'Joana Lima', 'cliente removida', 'Renata Alves',
    ]);
    expect(within(main).getByText('5 atendimentos').parentElement!.textContent).toBe('Segunda-feira, 28/12/2026 · 5 atendimentos');
    expect(within(main).getByRole('link', { name: 'https://agenda.exemplo.com.br/studio-aurora' })).toBeTruthy();
  });

  it('novo e meio: passos antes de Hoje, atual com aria-current e h3, "Feito" por texto e sem link', async () => {
    let main = await renderizar({ vista: 'novo' });
    expect(titulos(main).slice(0, 4)).toEqual(['H1 Olá, Helena', 'H2 Para começar', 'H3 Informar o meio de pagamento', 'H2 Hoje']);
    expect(within(main).getByText('0 de 4 passos prontos')).toBeTruthy();
    expect(primarios(main)).toEqual(['Ir para Assinatura']);
    expect(within(main).getByTestId('faixa-do-plano').textContent).toContain('Informe o meio de pagamento para receber reservas.');
    expect(main.textContent).toContain('As reservas abrem quando a assinatura é ativada.');
    expect(main.textContent).toContain('A página está no ar, mas mostra “Agendamento indisponível”.');
    expect(within(main).queryByRole('link', { name: 'Nova reserva' })).toBeNull();
    main = await renderizar({ vista: 'meio' });
    const itens = within(within(main).getByRole('region', { name: 'Para começar' })).getAllByRole('listitem');
    expect(itens.map((i) => i.getAttribute('aria-current'))).toEqual([null, null, 'step', null]);
    expect(itens[0].textContent).toContain('Informar o meio de pagamento · Feito');
    expect(itens[1].textContent).toContain('Cadastrar quem atende · Feito');
    for (const feito of itens.slice(0, 2)) expect(within(feito).queryByRole('link')).toBeNull();
    expect(within(itens[3]).getByRole('link', { name: 'Definir a jornada' }).getAttribute('href')).toBe('/painel/profissionais/demo-ana/jornada');
  });

  it('pendente e suspenso: faixa do plano; só a pendente tem passo; nenhum "Nova reserva"', async () => {
    let main = await renderizar({ vista: 'pendente' });
    expect(within(main).getByTestId('faixa-do-plano').textContent).toContain('Assinatura pendente');
    expect(primarios(main)).toEqual(['Ir para Assinatura']);
    expect(within(main).queryByRole('link', { name: 'Nova reserva' })).toBeNull();
    main = await renderizar({ vista: 'suspenso' });
    expect(within(main).getByTestId('faixa-do-plano')).toBeTruthy();
    expect(primarios(main)).toEqual([]);
    expect(titulos(main)).toEqual(['H1 Olá, Helena', 'H2 Hoje', 'H2 Página do salão']);
  });

  it('terminou, cheio e truncado: vazio com pendência, "Mais" e "Ver todos"', async () => {
    let main = await renderizar({ vista: 'terminou' });
    expect(within(main).getByText('Nenhum outro atendimento hoje.')).toBeTruthy();
    expect(within(main).getByText(/2 atendimentos já terminaram\./)).toBeTruthy();
    expect(within(main).getByRole('link', { name: 'Marcar na agenda' })).toBeTruthy();
    main = await renderizar({ vista: 'cheio' });
    expect(within(main).getAllByRole('link', { name: /^Cliente / })).toHaveLength(8);
    expect(within(main).getByRole('link', { name: 'Mais 4 atendimentos hoje' })).toBeTruthy();
    main = await renderizar({ vista: 'truncado' });
    expect(main.textContent).toContain('pelo menos 199 atendimentos');
    expect(main.textContent).not.toMatch(/Mais \d|Nenhum outro/);
    expect(within(main).getByRole('link', { name: 'Ver todos na agenda de hoje' })).toBeTruthy();
  });

  it('profissional: sem "com ", passos, página nem endereço; sem jornada, a orientação', async () => {
    let main = await renderizar({ vista: 'profissional' });
    expect(titulos(main)).toEqual(['H1 Olá, Ana', 'H2 Hoje']);
    expect(main.innerHTML).not.toMatch(/com |lateral|studio-aurora|Bia/);
    expect(within(main).getByRole('link', { name: 'Minha jornada' })).toBeTruthy();
    main = await renderizar({ vista: 'profissional-sem-jornada' });
    expect(main.textContent).toContain('Sua jornada ainda não foi cadastrada. Fale com o gestor do salão.');
  });

  it('sem-endereco: caminho relativo, sem "Copiar link"; falha: frase neutra', async () => {
    let main = await renderizar({ vista: 'sem-endereco' });
    expect(within(main).getByRole('link', { name: '/studio-aurora' })).toBeTruthy();
    expect(within(main).queryByRole('status')).toBeNull();
    main = await renderizar({ vista: 'falha' });
    expect(main.textContent).toContain('Não foi possível verificar agora se a página está recebendo reservas.');
  });
});
