import { describe, expect, it } from 'vitest';

import type { EstadoDaVisita, ItemDaVisita } from '@/server/repos/remarcacao-cliente';

import { avaliarSituacao, itensDaVisita, remarcacoesDeHoje } from './situacao';

const INICIO = new Date('2026-12-01T13:00:00Z');
const H = 3_600_000;
const item = (sobre: Partial<ItemDaVisita> = {}): ItemDaVisita => ({
  id: 'i1',
  servicoId: 's1',
  servicoNome: 'Corte',
  servicoAtivo: true,
  profissionalId: 'p1',
  profissionalNome: 'Ana',
  profissionalAtivo: true,
  vinculado: true,
  inicio: INICIO,
  fim: new Date(INICIO.getTime() + H),
  status: 'confirmado',
  precoCentavos: 1000,
  duracaoMin: 60,
  ...sobre,
});
const estado = (sobre: Partial<EstadoDaVisita> = {}): EstadoDaVisita => ({
  reservaId: 'r1',
  clienteId: 'c1',
  status: 'confirmado',
  revisao: 0,
  clienteAnonimizada: false,
  fuso: 'America/Sao_Paulo',
  itens: [item()],
  remarcacoesRecentes: [],
  ...sobre,
});
const antes = (ms: number) => new Date(INICIO.getTime() - ms);
const avaliar = (e: EstadoDaVisita | null, agora = antes(24 * H), podeAgendar = true) => avaliarSituacao(e, { agora, podeAgendar });

describe('avaliarSituacao (D-058 RN-5, RN-6)', () => {
  it('invalido: nula, anonimizada, status derivado final ou visita já começada', () => {
    const invalido = { situacao: 'invalido' };
    expect(avaliar(null)).toEqual(invalido);
    expect(avaliar(estado({ clienteAnonimizada: true }))).toEqual(invalido);
    for (const status of ['cancelado', 'concluido', 'nao_compareceu'] as const) expect(avaliar(estado({ status }))).toEqual(invalido);
    expect(avaliar(estado(), INICIO)).toEqual(invalido);
    expect(avaliar(estado({ itens: [item({ status: 'cancelado' })] }))).toEqual(invalido);
  });

  it('CA-5: exatamente 2 h antes altera; 1 ms a menos, não', () => {
    expect(avaliar(estado(), antes(2 * H))).toEqual({ situacao: 'alteravel' });
    expect(avaliar(estado(), antes(2 * H - 1))).toEqual({ situacao: 'so_consulta', causa: 'prazo' });
  });

  it('o prazo é do menor início entre os itens não cancelados', () => {
    const cedo = item({ id: 'i0', inicio: antes(3 * H), status: 'cancelado' });
    expect(avaliar(estado({ itens: [cedo, item()] }), antes(2 * H))).toEqual({ situacao: 'alteravel' });
    expect(avaliar(estado({ itens: [{ ...cedo, status: 'confirmado' }, item()] }), antes(4 * H))).toEqual({ situacao: 'so_consulta', causa: 'prazo' });
    expect(itensDaVisita([cedo, item()]).map((i) => i.id)).toEqual(['i1']);
  });

  it('cada causa de so_consulta, na ordem', () => {
    const causa = (e: Partial<EstadoDaVisita>, pode = true) => avaliar(estado(e), undefined, pode);
    expect(causa({ itens: [item(), item({ id: 'i2', status: 'nao_compareceu' })] }, false)).toEqual({ situacao: 'so_consulta', causa: 'status_dos_itens' });
    expect(causa({ itens: [item({ servicoAtivo: false })] }, false)).toEqual({ situacao: 'so_consulta', causa: 'salao' });
    for (const x of [{ servicoAtivo: false }, { profissionalAtivo: false }, { vinculado: false }]) {
      expect(causa({ itens: [item(x)], remarcacoesRecentes: Array(5).fill(antes(24 * H)) })).toEqual({ situacao: 'so_consulta', causa: 'oferta' });
    }
    expect(causa({ remarcacoesRecentes: Array(5).fill(antes(24 * H)) })).toEqual({ situacao: 'so_consulta', causa: 'limite_diario' });
    expect(causa({ remarcacoesRecentes: Array(4).fill(antes(24 * H)) })).toEqual({ situacao: 'alteravel' });
  });

  it('o limite é do dia civil do salão, não do UTC nem do processo', () => {
    // 02:30Z = 23:30 da véspera em São Paulo e 22:30 em Manaus; 03:30Z = 00:30 em São Paulo e 23:30 em Manaus.
    const vespera = new Date('2026-11-30T02:30:00Z');
    const agora = new Date('2026-11-30T03:30:00Z');
    const conta = (fuso: string) => remarcacoesDeHoje(estado({ fuso, remarcacoesRecentes: [vespera, agora] }), agora);
    expect([conta('America/Sao_Paulo'), conta('America/Manaus')]).toEqual([1, 2]);
  });
});
