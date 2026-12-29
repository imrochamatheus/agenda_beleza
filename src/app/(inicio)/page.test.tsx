/** @vitest-environment jsdom */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DIAS_TESTE, PRECO_MENSAL_CENTAVOS } from '@/config/plano';
import { formatarMoeda } from '@/lib/format';
import { siteConfig } from '@/lib/site';

// No Next, importar um SVG devolve { src, width, height }; no Vite, só o endereço.
vi.mock('./plim-atendendo.svg', () => ({ default: { src: '/mascote.svg', width: 328, height: 340 } }));
vi.mock('next/font/local', () => ({ default: () => ({ className: 'cls', variable: 'var-fonte' }) }));

const { default: Home, metadata } = await import('./page');

afterEach(cleanup);

const regiao = (nome: string) => within(screen.getByRole('region', { name: nome }));
const destino = (elemento: HTMLElement) => elemento.getAttribute('href');

/** Texto e descrições acessíveis da página sem os nós da marca. */
function textoSemMarca(container: HTMLElement): string {
  const copia = container.cloneNode(true) as HTMLElement;
  const marcas = [...copia.querySelectorAll('a[href="/"]')];
  expect(marcas).toHaveLength(2);
  marcas.forEach((m) => m.remove());
  const rotulos = [...copia.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label'));
  return [copia.textContent, ...rotulos].join(' ');
}

describe('página inicial (D-053)', () => {
  it('R2-5: h1 exato e metadados', () => {
    render(<Home />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Tocou, plim, marcou.');
    expect(metadata).toEqual({ title: 'Plim, marcou!', description: siteConfig.inicio.descricao });
  });

  it('RN-11: a primeira seção cita salão, barbearia e studio', () => {
    render(<Home />);
    expect(regiao(siteConfig.inicio.titulo).getByText(/salão, barbearia e studio/)).toBeTruthy();
  });

  it('CA-27: um h1, um main e nenhum nível de título pulado', () => {
    const { container } = render(<Home />);
    expect(screen.getAllByRole('main')).toHaveLength(1);
    const niveis = [...container.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((t) => Number(t.tagName[1]));
    expect(niveis.filter((n) => n === 1)).toHaveLength(1);
    expect(niveis[0]).toBe(1);
    niveis.slice(1).forEach((n, i) => expect(n - niveis[i]).toBeLessThanOrEqual(1));
  });

  it('CA-17, R2-4: nenhum termo proibido, travessão ou nome da marca fora da marca, do título e da confirmação', () => {
    const { container } = render(<Home />);
    const texto = textoSemMarca(container).replaceAll(siteConfig.confirmacao, '').replace(siteConfig.inicio.titulo, '');
    expect(texto).not.toMatch(
      /plim|suas clientes|sozinhas|telegram|lembrete|notificação|agente|robô|assistente|inteligência artificial|sem cartão|sem compromisso|trinks|appbarber|appbeleza/i,
    );
    expect(texto).not.toMatch(/[—–]/);
  });

  it('CA-18: o WhatsApp avisa em três momentos, só para quem autorizou', () => {
    render(<Home />);
    const secao = regiao('Mudou o horário? Quem marcou fica sabendo.');
    expect(secao.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Marcou',
      'Remarcou',
      'Cancelou',
    ]);
    expect(secao.getAllByRole('listitem')).toHaveLength(3);
    expect(secao.getByText(/em três momentos, só para quem autorizou receber/)).toBeTruthy();
  });

  it('R2-10: toda confirmação de horário começa com a frase da marca', () => {
    render(<Home />);
    const pedido = regiao('Dois toques no mesmo horário. Só um marca.').getByText('Rafael').closest('li');
    expect(pedido?.querySelector('span')?.textContent).toBe('Plim, marcado! Até terça, às 10:00.');
  });

  it('R3-6: as três mensagens são os modelos do WhatsApp preenchidos', () => {
    const doc = readFileSync(join(process.cwd(), 'docs/whatsapp-templates.md'), 'utf8');
    const preencher = (modelo: string, valores: string[]) => {
      const texto = new RegExp(`### \`${modelo}\`[^\\n]*\\nTexto: \`([^\\n]*)\`\\n`).exec(doc)![1];
      return valores.reduce((t, v, i) => t.replace(`{{${i + 1}}}`, v), texto);
    };
    const salao = 'Espaço Lume';
    render(<Home />);
    const mensagens = regiao('Mudou o horário? Quem marcou fica sabendo.').getAllByRole('listitem');
    expect(mensagens.map((m) => m.querySelector('p')?.textContent)).toEqual([
      preencher('confirmacao', [salao, '12/01/2027', '10:00 Barba com Davi']),
      preencher('remarcacao', [salao, 'Barba', 'Davi', '12/01/2027', '15:00']),
      preencher('cancelamento', [salao, 'Barba', '12/01/2027', '15:00']),
    ]);
    expect(mensagens[0].querySelector('p')?.textContent).toMatch(/^Plim, marcado! /);
  });

  it('R3-7: mascote só como ilustração, ao lado do título das dúvidas', () => {
    const { container } = render(<Home />);
    const imagens = container.querySelectorAll('img');
    expect(imagens).toHaveLength(1);
    expect(imagens[0].getAttribute('alt')).toBe('');
    expect(imagens[0].previousElementSibling?.textContent).toBe('Dúvidas frequentes');
  });

  it('CA-19: preço, dias de teste, equipe sem limite e meio de pagamento', () => {
    render(<Home />);
    const preco = formatarMoeda(PRECO_MENSAL_CENTAVOS);
    const abertura = screen.getByRole('region', { name: siteConfig.inicio.titulo }).textContent;
    expect(abertura).toContain(
      `${preco} por mês, com ${DIAS_TESTE} dias de teste. O teste pede um meio de pagamento.`,
    );
    const plano = screen.getByRole('region', { name: 'Um plano só' }).textContent;
    expect(plano).toContain(`${preco}/mês`);
    expect(plano).toContain('Sem limite de profissionais');
    expect(plano).toContain(`São ${DIAS_TESTE} dias grátis, contados a partir do momento em que você informa o meio`);
  });

  it('CA-20: apresenta perfil, fotos e avaliações verificadas', () => {
    render(<Home />);
    const secao = regiao('Quem marca não precisa criar conta');
    expect(secao.getByText(/^Perfil, fotos/)).toBeTruthy();
    expect(secao.getByText(/^Avaliações verificadas/)).toBeTruthy();
  });

  it('CA-21, R2-7: links por região', () => {
    render(<Home />);
    const acesso = within(screen.getByRole('navigation', { name: 'Acesso' }));
    expect(destino(acesso.getByRole('link', { name: 'Entrar' }))).toBe('/entrar');
    expect(destino(acesso.getByRole('link', { name: 'Criar conta' }))).toBe('/cadastro');
    for (const nome of [siteConfig.inicio.titulo, 'Sua agenda pode abrir hoje.']) {
      expect(destino(regiao(nome).getByRole('link', { name: 'Criar minha conta' }))).toBe('/cadastro');
    }
    expect(destino(regiao('Sua agenda pode abrir hoje.').getByRole('link', { name: 'Entrar' }))).toBe('/entrar');
    const rodape = within(screen.getByRole('navigation', { name: 'Rodapé' }));
    expect(rodape.getAllByRole('link').map((a) => [a.textContent, destino(a)])).toEqual([
      ['Dúvidas', '#duvidas'],
      ['Termos de Uso', '/termos'],
      ['Política de Privacidade', '/privacidade'],
    ]);
    expect(screen.getAllByRole('link', { name: siteConfig.name }).map(destino)).toEqual(['/', '/']);
    expect(destino(screen.getByRole('link', { name: 'Pular para o conteúdo' }))).toBe(
      `#${screen.getByRole('main').id}`,
    );
  });

  it('CA-25: ilustrações descritas como exemplo e sem nada focável', () => {
    render(<Home />);
    const imagens = screen.getAllByRole('img').filter((i) => i.tagName !== 'svg');
    expect(imagens).toHaveLength(2);
    for (const imagem of imagens) {
      expect(imagem.getAttribute('aria-label')).toMatch(/^Exemplo d/);
      expect(imagem.querySelectorAll('a,button,input,summary,[tabindex],[aria-label]')).toHaveLength(0);
    }
  });

  it('R2-6, R2-CA-5: oito dúvidas fechadas, sem name, com preço e dias do plano', () => {
    const { container } = render(<Home />);
    const secao = container.querySelector('#duvidas')!;
    expect(within(secao as HTMLElement).getByRole('heading', { level: 2 }).textContent).toBe('Dúvidas frequentes');
    const duvidas = [...secao.querySelectorAll('details')];
    expect(duvidas.map((d) => d.querySelector('summary')!.textContent)).toEqual([
      'Preciso instalar alguma coisa?',
      'Quem marca precisa criar conta?',
      'Posso testar antes de pagar?',
      'O preço muda com o tamanho da equipe?',
      'E quem prefere ligar ou aparecer na hora?',
      'Posso escolher com quanta antecedência aceito reservas?',
      'E se a pessoa precisar remarcar?',
      'Posso cancelar a assinatura?',
    ]);
    for (const d of duvidas) {
      expect(d.open).toBe(false);
      expect(d.hasAttribute('name')).toBe(false);
      expect(d.querySelector('p')!.textContent).not.toBe('');
    }
    expect(duvidas[2].textContent).toContain(`Sim, por ${DIAS_TESTE} dias.`);
    expect(duvidas[3].textContent).toContain(`São ${formatarMoeda(PRECO_MENSAL_CENTAVOS)} por mês`);
  });
});
