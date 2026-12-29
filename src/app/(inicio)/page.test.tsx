/** @vitest-environment jsdom */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DIAS_TESTE, PRECO_MENSAL_CENTAVOS, PROMOCAO } from '@/config/plano';
import { formatarMoeda } from '@/lib/format';
import { siteConfig } from '@/lib/site';

// No Next, importar um SVG devolve { src, width, height }; no Vite, só o endereço.
vi.mock('./plim-atendendo.svg', () => ({ default: { src: '/mascote.svg', width: 328, height: 340 } }));
vi.mock('next/font/local', () => ({ default: () => ({ className: 'cls', variable: 'var-fonte' }) }));

const { default: Home, metadata, revalidate } = await import('./page');

// Último e primeiro instante de cada lado da virada (fim de 28/02/2027 em Brasília).
const NA_PROMOCAO = new Date('2027-03-01T02:59:59.999Z');
const DEPOIS = new Date('2027-03-01T03:00:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NA_PROMOCAO);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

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
    expect(regiao(siteConfig.inicio.titulo).getByText(/salão, barbearia ou studio/)).toBeTruthy();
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
      /plim|suas clientes|sozinhas|telegram|notificação|agente|robô|assistente|inteligência artificial|sem cartão|sem compromisso|trinks|appbarber|appbeleza/i,
    );
    expect(texto).not.toMatch(/[—–]/);
  });

  it('CA-18: o WhatsApp avisa em três momentos, só para quem autorizou', () => {
    render(<Home />);
    const secao = regiao('Um WhatsApp na hora certa, sem você digitar');
    expect(secao.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Marcou',
      'Lembrete',
      'Avaliação',
    ]);
    expect(secao.getAllByRole('listitem')).toHaveLength(3);
    expect(secao.getByText('Mensagens automáticas em três momentos, só para quem autorizou receber.')).toBeTruthy();
  });

  it('R2-10: toda confirmação de horário começa com a frase da marca', () => {
    render(<Home />);
    const pedido = regiao('Dois toques no mesmo horário. Só um marca.').getByText('Rafael').closest('li');
    expect(pedido?.querySelector('span')?.textContent).toBe('Plim, marcado! Até terça, às 10:00.');
  });

  it('R3-6, R4-1: confirmação e avaliação são os modelos do WhatsApp preenchidos', () => {
    const doc = readFileSync(join(process.cwd(), 'docs/whatsapp-templates.md'), 'utf8');
    const preencher = (modelo: string, valores: string[]) => {
      const texto = new RegExp(`### \`${modelo}\`[^\\n]*\\nTexto: \`([^\\n]*)\`\\n`).exec(doc)![1];
      return valores.reduce((t, v, i) => t.replace(`{{${i + 1}}}`, v), texto);
    };
    const salao = 'Espaço Lume';
    render(<Home />);
    const mensagens = regiao('Um WhatsApp na hora certa, sem você digitar').getAllByRole('listitem');
    expect(mensagens.map((m) => m.querySelector('p')?.textContent)).toEqual([
      preencher('confirmacao', [salao, '12/01/2027', '10:00 Barba com Davi']),
      'Olá! Lembrete do seu horário no Espaço Lume: 12/01/2027, 10:00 Barba com Davi. Até lá!',
      preencher('convite_avaliacao', [salao, '[link da avaliação]']),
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

  // Parágrafos inteiros da região, na ordem.
  const paragrafos = (nome: string) =>
    [...screen.getByRole('region', { name: nome }).querySelectorAll('p')].map((p) => p.textContent);

  it('CA-19, R4-1: preço, prazo e plano durante a promoção', () => {
    render(<Home />);
    const preco = formatarMoeda(PROMOCAO.precoMensalCentavos);
    expect(paragrafos(siteConfig.inicio.titulo)).toContain(
      `${DIAS_TESTE} dias grátis. Depois, ${preco} por mês durante 12 meses, para quem assinar até 28/02/2027.`,
    );
    expect(paragrafos('Comece 2027 com o pé direito')).toEqual([
      'Promoção de inauguração',
      `${preco}/mês`,
      `Durante 12 meses, depois dos ${DIAS_TESTE} dias grátis. Sem limite de profissionais.`,
      `Para quem assinar até 28/02/2027. Depois dos 12 meses, passa a ${formatarMoeda(PRECO_MENSAL_CENTAVOS)} por mês. Se cancelar durante os dias grátis, não há cobrança.`,
    ]);
    expect(paragrafos('Dúvidas frequentes')).toContain('Não. O valor do plano é o mesmo, com quantas pessoas você tiver.');
  });

  it('CA-19, R4-1: depois da promoção, o preço normal e nada sobre ela', () => {
    vi.setSystemTime(DEPOIS);
    const { container } = render(<Home />);
    const preco = formatarMoeda(PRECO_MENSAL_CENTAVOS);
    expect(paragrafos(siteConfig.inicio.titulo)).toContain(`${DIAS_TESTE} dias grátis. Depois, ${preco} por mês.`);
    expect(paragrafos('Um plano só')).toEqual([
      `${preco}/mês`,
      'Por salão, barbearia ou studio. Sem limite de profissionais.',
      `São ${DIAS_TESTE} dias grátis, contados a partir do momento em que você informa o meio de pagamento. Se cancelar durante o teste, não há cobrança.`,
    ]);
    expect(paragrafos('Dúvidas frequentes')).toContain('Não. O valor do plano é o mesmo, com quantas pessoas você tiver.');
    expect(container.textContent).not.toMatch(/19,99|promoção|28\/02|12 meses/i);
  });

  it('R4: a página se renova a cada hora, para a promoção sair sozinha', () => {
    expect(revalidate).toBe(3600);
  });

  it('R4-1: seções na ordem, com os textos e os passos', () => {
    render(<Home />);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'A gente organiza. Você ganha tempo.',
      'Dois toques no mesmo horário. Só um marca.',
      'Você diz quem faz o quê',
      'Um WhatsApp na hora certa, sem você digitar',
      'Como começar',
      'Comece 2027 com o pé direito',
      'Dúvidas frequentes',
      'Sua agenda pode abrir hoje.',
    ]);
    expect(paragrafos(siteConfig.inicio.titulo)[0]).toBe(
      'A agenda online que organiza os horários do seu salão, barbearia ou studio. Assim sobra mais tempo para o resto.',
    );
    expect(paragrafos('A gente organiza. Você ganha tempo.')[0]).toBe(
      'Você divulga um endereço só seu. A pessoa escolhe o serviço e o horário pelo celular, e tudo aparece organizado na sua agenda.',
    );
    const equipe = paragrafos('Você diz quem faz o quê');
    expect(equipe[0]).toBe(
      'A página só oferece quem atende aquele serviço. E você cuida da agenda da equipe inteira em um só lugar.',
    );
    expect(equipe).toContain(
      'Precisou atender fora da jornada? Você marca, sem passar por cima de outro atendimento.',
    );
    expect(regiao('Como começar').getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Crie sua conta e confirme o e-mail.',
      `Informe um meio de pagamento e ganhe ${DIAS_TESTE} dias grátis.`,
      'Cadastre serviços, equipe e horários.',
      'Divulgue o endereço da sua página.',
    ]);
  });

  it('R4-2: nada do que saiu da divulgação', () => {
    const { container } = render(<Home />);
    expect(container.textContent).not.toMatch(/não precisa criar conta|próprio acesso|remarcou|cancelou|remarcar/i);
  });

  it('CA-20: apresenta perfil, fotos e avaliações verificadas', () => {
    render(<Home />);
    const secao = regiao('A gente organiza. Você ganha tempo.');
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
      'Como meus clientes marcam?',
      'Posso testar antes de pagar?',
      'O preço muda com o tamanho da equipe?',
      'E quem prefere ligar ou aparecer na hora?',
      'Posso escolher com quanta antecedência aceito reservas?',
      'Minha equipe também pode acessar?',
      'Posso cancelar a assinatura?',
    ]);
    for (const d of duvidas) {
      expect(d.open).toBe(false);
      expect(d.hasAttribute('name')).toBe(false);
      expect(d.querySelector('p')!.textContent).not.toBe('');
    }
    const resposta = (i: number) => duvidas[i].querySelector('p')!.textContent;
    expect(resposta(1)).toBe(
      'Pelo endereço da sua página. A pessoa escolhe o serviço, o dia e o horário, deixa os dados de contato e pronto.',
    );
    expect(resposta(2)).toBe(
      `Sim. Os primeiros ${DIAS_TESTE} dias são grátis e começam quando você informa um meio de pagamento. Se cancelar antes do fim, não há cobrança.`,
    );
    expect(resposta(6)).toBe(
      'Pode. Se você quiser, convide cada profissional por e-mail. Se preferir, só você cuida de tudo.',
    );
  });
});
