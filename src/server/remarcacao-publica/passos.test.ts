import { describe, expect, it } from 'vitest';

import type { ItemDaVisita } from '@/server/repos/remarcacao-cliente';

import { ajusteDaVisita, hrefAlterar, hrefDaSemana, hrefDoDia, hrefFiltro, lerPassoDaVisita, lerPedidoDoEnvio } from './passos';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const FUSO = 'America/Sao_Paulo';
const item = (n: number, inicio: string): ItemDaVisita => ({
  id: id(n), servicoId: id(100 + n), servicoNome: `S${n}`, servicoAtivo: true, profissionalId: id(200 + n), profissionalNome: `P${n}`,
  profissionalAtivo: true, vinculado: true, inicio: new Date(inicio), fim: new Date(Date.parse(inicio) + 3_600_000), status: 'confirmado',
  precoCentavos: 1000, duracaoMin: 60,
});
// 22:30 locais do dia 12/01: já é dia 13 em UTC.
const VISITA = [item(1, '2027-01-13T01:30:00.000Z'), item(2, '2027-01-13T02:30:00.000Z')];
const JANELA = { hoje: { ano: 2027, mes: 1, dia: 4 }, janelaDias: 30 };
const H = `${id(201)}_2027-01-15T17:00:00.000Z`;
const S = [id(101), id(102)];

describe('lerPassoDaVisita', () => {
  it('sem parâmetros abre na semana da visita, no dia civil do salão, com os serviços dela', () => {
    expect(lerPassoDaVisita({}, VISITA, FUSO, JANELA)).toEqual({ passo: 'dia', s: S, semana: { ano: 2027, mes: 1, dia: 11 }, aviso: null });
  });

  it('visita além da janela abre na semana de hoje; `de` da URL prevalece', () => {
    expect(lerPassoDaVisita({}, VISITA, FUSO, { ...JANELA, janelaDias: 7 })).toMatchObject({ semana: JANELA.hoje });
    expect(lerPassoDaVisita({ de: '2027-01-20' }, VISITA, FUSO, JANELA)).toMatchObject({ semana: { ano: 2027, mes: 1, dia: 18 } });
    expect(lerPassoDaVisita({ de: 'x' }, VISITA, FUSO, JANELA)).toMatchObject({ semana: { ano: 2027, mes: 1, dia: 11 } });
  });

  it('ignora `s`, `aviso` e `alterar=servicos` da URL', () => {
    const p = lerPassoDaVisita({ s: id(999), aviso: 'servico_indisponivel', alterar: 'servicos', data: '2027-01-15' }, VISITA, FUSO, JANELA);
    expect(p).toMatchObject({ passo: 'servico', s: S, indice: 0, aviso: null, alterando: false });
  });

  it('data fora da janela volta à régua; todos os itens levam à conferência; `alterar=1` reabre um', () => {
    expect(lerPassoDaVisita({ data: '2027-03-01' }, VISITA, FUSO, JANELA)).toMatchObject({ passo: 'dia' });
    const q = { data: '2027-01-15', h0: H, h1: H };
    expect(lerPassoDaVisita(q, VISITA, FUSO, JANELA)).toMatchObject({ passo: 'dados', s: S });
    expect(lerPassoDaVisita({ ...q, alterar: '1' }, VISITA, FUSO, JANELA)).toMatchObject({ passo: 'servico', indice: 1, alterando: true });
    expect(lerPassoDaVisita({ data: '2027-01-15', h0: H, enviado: '1' }, VISITA, FUSO, JANELA)).toMatchObject({ indice: 1, aviso: 'sem_selecao' });
  });
});

it('ajusteDaVisita: a própria reserva não ocupa e valem as durações gravadas', () => {
  expect(ajusteDaVisita(id(9), VISITA)).toEqual({ ignorarReservaId: id(9), duracaoMinPorServico: { [id(101)]: 60, [id(102)]: 60 } });
});

describe('links', () => {
  it('nenhum leva `s` e todos terminam em #remarcar', () => {
    const q = { data: '2027-01-15', h: [H, null] };
    const h = encodeURIComponent(H);
    expect(hrefDoDia('/b', '2027-01-15')).toBe('/b?data=2027-01-15#remarcar');
    expect(hrefDaSemana('/b', '2027-01-11')).toBe('/b?de=2027-01-11#remarcar');
    expect(hrefAlterar('/b', q, 0)).toBe(`/b?data=2027-01-15&h0=${h}&alterar=0#remarcar`);
    expect(hrefFiltro('/b', q, id(201), 1)).toBe(`/b?data=2027-01-15&h0=${h}&f=${id(201)}&alterar=1#remarcar`);
    expect(hrefFiltro('/b', q, null, null)).toBe(`/b?data=2027-01-15&h0=${h}#remarcar`);
  });
});

describe('lerPedidoDoEnvio', () => {
  it('lê os itens contíguos pelo id', () => {
    const r = lerPedidoDoEnvio({ revisao: '3', i0: id(2).toUpperCase(), h0: H, i1: id(1), h1: H });
    expect(r).toMatchObject({ revisao: 3, itens: [{ itemId: id(2) }, { itemId: id(1), item: { profissionalId: id(201) } }] });
  });

  it.each([
    ['sem revisão', { i0: id(1), h0: H }],
    ['revisão negativa', { revisao: '-1', i0: id(1), h0: H }],
    ['revisão repetida', { revisao: ['0', '1'], i0: id(1), h0: H }],
    ['sem itens', { revisao: '0' }],
    ['item sem horário', { revisao: '0', i0: id(1) }],
    ['horário sem item', { revisao: '0', h0: H }],
    ['id malformado', { revisao: '0', i0: 'x', h0: H }],
    ['horário malformado', { revisao: '0', i0: id(1), h0: 'x' }],
  ])('%s: null', (_n, p) => {
    expect(lerPedidoDoEnvio(p)).toBeNull();
  });
});
