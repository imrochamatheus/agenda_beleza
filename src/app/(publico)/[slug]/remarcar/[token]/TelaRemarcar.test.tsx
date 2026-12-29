/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { visaoDaVitrine } from '@/app/dev/remarcar/demonstracao';
import type { VisaoRemarcacao } from '@/server/remarcacao-publica/tipos';

import type { AcaoRemarcar } from './formulario';
import { TelaRemarcar } from './TelaRemarcar';

// D-058 T-7: cada vista do web-design §4, com as visões da vitrine (as mesmas funções puras da página).
// Segunda-feira, 04/01/2027, 09:00 em São Paulo: o exemplo é na terça, 05/01.
const AGORA = new Date('2027-01-04T12:00:00Z');
const visao = (vista?: string, o: { servicos?: number; params?: Record<string, string>; comTelefone?: boolean } = {}) =>
  visaoDaVitrine({ vista, servicos: o.servicos ?? 1, comTelefone: o.comTelefone ?? true, params: o.params ?? {}, agora: AGORA });
const nunca: AcaoRemarcar = vi.fn();
const montar = (v: VisaoRemarcacao, acao: AcaoRemarcar = nunca) =>
  render(<TelaRemarcar acao={acao} base="/x/remarcar/T" slug="x" token="T" visao={v} />).container;
const h1 = () => screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent);
const link = (nome: string | RegExp) => screen.getByRole('link', { name: nome }).getAttribute('href');

describe('escolha', () => {
  it('sem dia: agendamento atual, régua própria e links sem serviços', () => {
    const el = montar(visao());
    expect(h1()).toEqual(['Seu agendamento']);
    expect(screen.getByRole('heading', { level: 2, name: 'Terça-feira, 05/01/2027' })).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Agendamento atual' })).getByText('09:00', { exact: false }).textContent).toContain('10:00');
    expect(screen.getByRole('heading', { level: 2, name: 'Mudar o horário' }).id).toBe('remarcar');
    expect(el.textContent).toContain('Você pode remarcar até 2 horas antes do horário marcado.');
    expect(el.textContent).toContain('Os dias riscados não têm horário livre.');
    expect(el.textContent).toContain('Os horários aparecem aqui, separados por profissional.');
    expect(link('Sexta-feira, 08/01/2027')).toBe('/x/remarcar/T?data=2027-01-08#remarcar');
    expect(link(/Próxima semana/)).toBe('/x/remarcar/T?de=2027-01-11#remarcar');
    expect(link('Ligar para (11) 3456-7890')).toBe('tel:+551134567890');
    expect(el.innerHTML).not.toMatch(/R\$|[?&]s=/);
  });

  it('com dia: frase com o horário atual, filtro, grades e "Conferir mudança"; sem telefone, só a frase', () => {
    const el = montar(visao(undefined, { params: { data: '2027-01-08' }, comTelefone: false }));
    expect(screen.getByRole('heading', { level: 3, name: 'Sexta-feira, 08/01/2027' })).toBeTruthy();
    expect(el.textContent).toContain('Escolha o horário de Escova. O atual é 05/01/2027, às 09:00, com Ana.');
    expect(screen.getByRole('navigation', { name: 'Filtrar por profissional' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 4, name: 'Ana' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Conferir mudança' })).toBeTruthy();
    expect(el.querySelectorAll('input:checked')).toHaveLength(0);
    expect(el.textContent).toContain('Para cancelar ou trocar um serviço, fale com o salão.');
    expect(screen.queryByRole('link', { name: /Ligar/ })).toBeNull();
    expect(screen.queryByText(/Serviço 1 de/)).toBeNull();
    expect(el.querySelector('form')!.getAttribute('method')).toBe('get');
  });

  it('três serviços: indicador, roteiro, horário atual marcado no mesmo dia e "Continuar"', () => {
    const el = montar(visao(undefined, { servicos: 3, params: { data: '2027-01-05' } }));
    expect(screen.getByRole('heading', { level: 2, name: 'Mudar o horário' }).getAttribute('aria-describedby')).toBe('remarcar-indicador');
    expect(screen.getByText('Serviço 1 de 3')).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Seu novo dia' })).getAllByRole('listitem')).toHaveLength(3);
    expect((el.querySelector('input:checked') as HTMLInputElement).value).toContain('2027-01-05T12:00:00.000Z');
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeTruthy();
  });

  it('segundo serviço: sem régua, "Alterar" do primeiro e "Escolher outro dia"; envio vazio avisa', () => {
    const h0 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa_2027-01-08T12:00:00.000Z';
    const el = montar(visao(undefined, { servicos: 3, params: { data: '2027-01-08', h0, enviado: '1' } }));
    expect(screen.getByRole('status').textContent).toContain('Escolha um horário para Hidratação.');
    expect(screen.queryByRole('heading', { name: 'Escolha o novo dia' })).toBeNull();
    expect(link('Alterar Escova (09:00 com Ana)')).toContain('alterar=0#remarcar');
    expect(link('Escolher outro dia')).toBe('/x/remarcar/T?de=2027-01-08#remarcar');
    expect((el.querySelector('input[name=h0]') as HTMLInputElement).value).toBe(h0);
    expect(el.querySelector('input[name=s]')).toBeNull();
  });

  it('dia fechado e conflito com os já escolhidos', () => {
    montar(visao(undefined, { params: { data: '2027-01-10' } }));
    expect(screen.getByRole('heading', { name: 'Nenhum horário para Escova neste dia' })).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    const v = visao(undefined, { params: { data: '2027-01-08' } });
    montar({ ...v, vazio: 'conflito' } as VisaoRemarcacao);
    expect(screen.getByRole('heading', { name: 'Os horários de Escova coincidem com os que você já escolheu' })).toBeTruthy();
  });

  it('avisos de horário e profissional que deixaram de valer', () => {
    const h0 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa_2027-01-08T12:07:00.000Z';
    const v = visao(undefined, { params: { data: '2027-01-08', h0 } });
    montar(v);
    expect(screen.getByRole('status').textContent).toContain('O horário das 09:07 de Escova não está mais disponível');
    montar({ ...v, aviso: 'profissional_indisponivel', horarioPerdidoIso: null } as VisaoRemarcacao);
    expect(screen.getAllByRole('status')[1].textContent).toContain('O profissional escolhido não está mais disponível');
  });

  it.each([
    [{ proxima: '2027-01-11', anterior: null }, 'Veja a próxima semana.'],
    [{ proxima: null, anterior: '2027-01-04' }, 'Esta é a última semana aberta. Volte à semana anterior.'],
    [{ proxima: null, anterior: null }, 'Não há dias abertos agora. Fale com o salão ou tente mais tarde.'],
  ])('semana vazia %j', (limites, texto) => {
    const v = visao('semana-vazia');
    if (v.tela !== 'dia') throw new Error(v.tela);
    const el = montar({ ...v, faixa: { ...v.faixa, ...limites } });
    expect(screen.getByRole('heading', { name: 'Nenhum dia desta semana tem horário' })).toBeTruthy();
    expect(el.textContent).toContain(texto);
  });
});

describe('conferência', () => {
  it('antes e depois, campos do envio e links; nada da duração', async () => {
    let enviado: FormData | null = null;
    const acao: AcaoRemarcar = async (_a, fd) => {
      enviado = fd;
      return visao('sucesso');
    };
    const el = montar(visao('conferencia'), acao);
    expect(screen.getByRole('heading', { level: 3, name: 'Antes: Terça-feira, 05/01/2027' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: /^Depois: / })).toBeTruthy();
    expect(el.textContent).toContain('Seu horário atual só muda depois que você confirmar.');
    expect(link('Manter como está')).toBe('/x/remarcar/T');
    expect(link('Alterar Escova (14:00 com Ana)')).toContain('#remarcar');
    expect(el.textContent).not.toContain('Sem mudança');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar novo horário' }));
    await waitFor(() => expect(h1()).toEqual(['Plim, marcado!']));
    expect([...enviado!.keys()]).toEqual(['slug', 'token', 'revisao', 'i0', 'h0']);
    // O foco sai num efeito, depois do desenho da nova tela.
    await waitFor(() => expect(document.activeElement!.getAttribute('tabindex')).toBe('-1'));
    expect(document.activeElement!.textContent).toContain('Seu horário foi remarcado.');
  });

  it('três serviços: "Sem mudança" só nos iguais; igual ao atual não tem envio', () => {
    montar(visao('conferencia', { servicos: 3 }));
    const depois = screen.getByRole('list', { name: 'Novo agendamento' });
    expect(within(depois).getAllByText('Sem mudança')).toHaveLength(2);
    const el = montar(visao('sem-mudanca'));
    expect(within(el).getByRole('status').textContent).toContain('Este já é o seu horário. Para remarcar, escolha outro dia ou outro horário.');
    expect(within(el).queryByRole('button')).toBeNull();
    expect(el.querySelector('form')).toBeNull();
  });
});

describe('respostas do envio', () => {
  it('sucesso: agendamento com fim, sem régua; três serviços lembram do intervalo', () => {
    const el = montar(visao('sucesso', { servicos: 3 }));
    expect(h1()).toEqual(['Plim, marcado!']);
    expect(within(screen.getByRole('list', { name: 'Seu dia' })).getAllByRole('listitem')).toHaveLength(3);
    expect(el.textContent).toContain('A agenda do salão já está atualizada. Este link continua mostrando o seu agendamento.');
    expect(el.textContent).toContain('Entre um serviço e outro você pode sair do salão');
    expect(el.textContent).not.toMatch(/WhatsApp/);
    expect(montar(visao('sucesso')).textContent).not.toContain('Entre um serviço');
  });

  it('tomado, um serviço: qual caiu e grades; o formulário é GET', () => {
    const el = montar(visao('tomado'));
    expect(screen.getByRole('heading', { level: 2, name: 'Escolha outro horário' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain(
      'O horário das 09:00 de Escova com Ana não está mais livre. Seu agendamento continua como estava.',
    );
    expect(el.querySelector('form')!.getAttribute('method')).toBe('get');
    expect(screen.queryByRole('list', { name: 'Seu novo dia' })).toBeNull();
    expect((el.querySelector('input[name=enviado]') as HTMLInputElement).value).toBe('0');
    expect(screen.getByRole('button', { name: 'Conferir mudança' })).toBeTruthy();
    expect(link('Escolher outro dia')).toMatch(/\?de=2027-01-\d{2}#remarcar$/);
  });

  it('tomado, dois de três: um bloco por serviço e o roteiro; sem horário restante, só outro dia', () => {
    montar(visao('tomado', { servicos: 3 }));
    expect(screen.getByRole('status').textContent).toContain('Os horários de Escova (09:00) e Hidratação (10:00) não estão mais livres.');
    expect(screen.getByRole('heading', { level: 3, name: 'Novo horário para Escova' })).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Seu novo dia' })).getAllByRole('listitem')).toHaveLength(3);
    const el = montar(visao('tomado-sem-horario'));
    expect(within(el).getByRole('heading', { name: 'Não há mais horários para Escova neste dia' })).toBeTruthy();
    expect(within(el).queryByRole('button')).toBeNull();
    expect(within(el).getAllByRole('link', { name: 'Escolher outro dia' })).toHaveLength(1);
  });

  it('mudou: aviso antes do cartão', () => {
    montar(visao('mudou'));
    expect(screen.getByRole('status').textContent).toContain('Seu agendamento mudou depois que você abriu esta página. Veja como está agora.');
  });

  it.each([
    ['prazo', 'Faltam menos de 2 horas para o seu horário. Para mudar ou cancelar, fale direto com o salão.'],
    ['limite-diario', 'Você já mudou este agendamento 5 vezes hoje. Para mudar de novo ou cancelar, fale com o salão.'],
    ['so-consulta', 'Não dá para mudar este agendamento por aqui. Para mudar ou cancelar, fale com o salão.'],
  ])('%s: só consulta, com o telefone', (vista, texto) => {
    const el = montar(visao(vista));
    expect(el.textContent).toContain(texto);
    expect(el.querySelector('form, input, button')).toBeNull();
    expect(link('Ligar para (11) 3456-7890')).toBe('tel:+551134567890');
    expect(within(montar(visao(vista, { comTelefone: false }))).queryByRole('link')).toBeNull();
  });

  it.each([
    ['invalido', 'Link inválido', 'Link inválido ou expirado.'],
    ['limitado', 'Espere um pouco', 'Muitas tentativas em pouco tempo. Espere alguns minutos e abra o link de novo.'],
    ['falha', 'Seu agendamento', 'Não deu para confirmar agora. Abra o link de novo para ver como está o seu horário.'],
  ])('%s', (vista, titulo, texto) => {
    const el = montar(visao(vista));
    expect(h1()).toEqual([titulo]);
    expect(el.textContent).toContain(texto);
    expect(el.querySelector('a, form')).toBeNull();
  });
});
