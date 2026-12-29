import { describe, expect, it } from 'vitest';

import { linhaDoItem, montarParametros, selecionarItens } from './parametros';
import type { ItemDosParametros } from './parametros';

// 2026-11-21T02:30:00Z = 20/11/2026 23:30 em São Paulo (dia diferente do UTC)
const item = (
  iso: string,
  servicoNome: string,
  profissionalNome: string,
  o: Partial<ItemDosParametros> = {},
): ItemDosParametros => ({
  inicio: new Date(iso),
  status: 'confirmado',
  revisao: 0,
  servicoNome,
  profissionalNome,
  ...o,
});
const dados = (itens: ItemDosParametros[], fuso = 'America/Sao_Paulo') => ({
  salaoNome: 'Studio Terra',
  fuso,
  itens,
  contato: '(11) 91234-5678',
});

describe('montarParametros: lembrete consolidado (D-050 CA-37; D-056 RN-11, CA-12, CB-4)', () => {
  it('salao, data, itens confirmados por início numa linha, e contato', () => {
    const p = montarParametros(
      dados([
        // fora de ordem de propósito; só os confirmados entram, de qualquer revisão
        item('2026-11-25T18:00:00Z', 'Manicure', 'Carla', { revisao: 2 }),
        item('2026-11-25T12:00:00Z', 'Escova', 'Ana', { status: 'cancelado', revisao: 1 }),
        item('2026-11-25T14:00:00Z', 'Corte', 'Duda'),
        item('2026-11-25T13:00:00Z', 'Hidratação', 'Bia', { status: 'concluido' }),
      ]),
    );
    expect(p).toEqual({
      salao: 'Studio Terra',
      data: '25/11/2026',
      itens: '11:00 Corte com Duda; 15:00 Manicure com Carla',
      contato: '(11) 91234-5678',
    });
    expect(Object.keys(p)).toEqual(['salao', 'data', 'itens', 'contato']);
  });

  it('usa o fuso do salão: data e hora do primeiro item no dia local', () => {
    const itens = [item('2026-11-21T02:30:00Z', 'Corte', 'Marina')];
    expect(montarParametros(dados(itens))).toMatchObject({ data: '20/11/2026', itens: '23:30 Corte com Marina' });
    expect(montarParametros(dados(itens, 'UTC'))).toMatchObject({ data: '21/11/2026', itens: '02:30 Corte com Marina' });
  });

  it('quebras de linha e controles em nomes viram espaço', () => {
    const p = montarParametros({
      ...dados([item('2026-11-25T12:00:00Z', 'Corte\nfeminino', 'Ana\r\nLima\u2028Reis')]),
      salaoNome: 'Studio\tTerra',
    });
    expect(p).toMatchObject({ salao: 'Studio Terra', itens: '09:00 Corte feminino com Ana Lima Reis' });
  });

  it('sem item confirmado → RangeError (a vigência já a teria descartado)', () => {
    for (const status of ['concluido', 'cancelado'] as const) {
      expect(() => montarParametros(dados([item('2026-11-25T12:00:00Z', 'Corte', 'Ana', { status })]))).toThrow(RangeError);
    }
  });
});

describe('selecionarItens: remarcação e cancelamento por item (D-050 RN-29)', () => {
  const itens = [
    item('2026-11-25T12:00:00Z', 'Escova', 'Ana', { revisao: 0 }),
    item('2026-11-25T16:30:00Z', 'Hidratação', 'Bia', { revisao: 2 }),
    item('2026-11-25T13:00:00Z', 'Manicure', 'Carla', { revisao: 1, status: 'cancelado' }),
  ];
  const nomes = (tipo: 'remarcacao' | 'cancelamento', lista: ItemDosParametros[], revisao: number) =>
    selecionarItens(tipo, lista, revisao).map((i) => linhaDoItem(i, 'America/Sao_Paulo'));

  it('remarcacao: só o item com a revisão da mensagem e confirmado', () => {
    expect(nomes('remarcacao', itens, 2)).toEqual(['13:30 Hidratação com Bia']);
  });

  it('cancelamento de um item: só o item cancelado na revisão', () => {
    expect(nomes('cancelamento', itens, 1)).toEqual(['10:00 Manicure com Carla']);
  });

  it('"cancelar todos": os cancelados na mesma revisão, por início', () => {
    const todos = [
      item('2026-11-25T15:00:00Z', 'Manicure', 'Carla', { revisao: 3, status: 'cancelado' }),
      item('2026-11-25T12:00:00Z', 'Escova', 'Ana', { revisao: 3, status: 'cancelado' }),
      item('2026-11-25T13:00:00Z', 'Hidratação', 'Bia', { revisao: 3, status: 'cancelado' }),
      item('2026-11-25T11:00:00Z', 'Corte', 'Ana', { revisao: 0, status: 'concluido' }),
    ];
    expect(nomes('cancelamento', todos, 3)).toEqual(['09:00 Escova com Ana', '10:00 Hidratação com Bia', '12:00 Manicure com Carla']);
  });

  it.each(['remarcacao', 'cancelamento'] as const)('%s sem item na revisão → RangeError', (tipo) => {
    expect(() => selecionarItens(tipo, itens, 9)).toThrow(RangeError);
  });
});
