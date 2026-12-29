import { describe, expect, it } from 'vitest';

import { canalAposentado, conferirVigencia, decidirCanal, decidirElegibilidade } from './elegibilidade';
import type { EntradaElegibilidade } from './elegibilidade';
import type { TipoMensagem } from './tipos';

const TIPOS: TipoMensagem[] = ['confirmacao', 'remarcacao', 'cancelamento', 'convite_avaliacao', 'lembrete'];
const base = (o: Partial<EntradaElegibilidade>): EntradaElegibilidade => ({
  tipo: 'remarcacao',
  canal: 'email',
  clienteAnonimizada: false,
  telefone: '+5511987654321',
  email: 'ana@exemplo.test',
  consentimentoMensagens: true,
  consentimentoConvite: true,
  consentimentoLembrete: true,
  ...o,
});

describe('decidirElegibilidade (RN-8, RN-12; CA-13, CA-14)', () => {
  it.each(['confirmacao', 'remarcacao', 'cancelamento'] as const)('%s exige mensagens_reserva', (tipo) => {
    expect(decidirElegibilidade(base({ tipo }))).toEqual({ acao: 'enviar' });
    expect(decidirElegibilidade(base({ tipo, consentimentoMensagens: false, consentimentoConvite: true }))).toEqual({
      acao: 'terminal',
      estado: 'nao_enviada',
      erroCodigo: 'sem_consentimento',
    });
  });

  it('convite_avaliacao exige só a finalidade convite_avaliacao', () => {
    const tipo = 'convite_avaliacao';
    expect(decidirElegibilidade(base({ tipo, consentimentoMensagens: false }))).toEqual({ acao: 'enviar' });
    expect(decidirElegibilidade(base({ tipo, consentimentoMensagens: true, consentimentoConvite: false }))).toEqual({
      acao: 'terminal',
      estado: 'nao_enviada',
      erroCodigo: 'sem_consentimento',
    });
  });

  it('lembrete exige só o aceite que já citava o lembrete, com código próprio (D-056 CA-19, D-5)', () => {
    const tipo = 'lembrete';
    expect(decidirElegibilidade(base({ tipo, consentimentoConvite: false }))).toEqual({ acao: 'enviar' });
    expect(decidirElegibilidade(base({ tipo, consentimentoLembrete: false }))).toEqual({
      acao: 'terminal',
      estado: 'nao_enviada',
      erroCodigo: 'sem_consentimento_lembrete',
    });
    // e o aceite antigo continua valendo para as outras mensagens
    expect(decidirElegibilidade(base({ tipo: 'remarcacao', consentimentoLembrete: false }))).toEqual({ acao: 'enviar' });
  });

  it.each(TIPOS)('%s: cliente anonimizada ou sem telefone → cancelada_anonimizacao', (tipo) => {
    const esperado = { acao: 'terminal', estado: 'cancelada_anonimizacao', erroCodigo: null };
    expect(decidirElegibilidade(base({ tipo, clienteAnonimizada: true }))).toEqual(esperado);
    expect(decidirElegibilidade(base({ tipo, telefone: null }))).toEqual(esperado);
    // a anonimização vence a falta de consentimento
    expect(
      decidirElegibilidade(base({ tipo, clienteAnonimizada: true, consentimentoMensagens: false, consentimentoConvite: false })),
    ).toEqual(esperado);
  });
});

describe('canal (D-056 C-1, C-4, E-1)', () => {
  it('decidirCanal: só o lembrete abaixo de 300 no mês vai por WhatsApp', () => {
    expect([0, 299, 300, 301].map((n) => decidirCanal('lembrete', n))).toEqual(['whatsapp', 'whatsapp', 'email', 'email']);
    for (const tipo of ['remarcacao', 'cancelamento', 'convite_avaliacao'] as const) expect(decidirCanal(tipo, 0)).toBe('email');
  });

  it('canalAposentado: WhatsApp de qualquer tipo que não o lembrete', () => {
    expect(TIPOS.filter((t) => canalAposentado(t, 'whatsapp'))).toEqual(['confirmacao', 'remarcacao', 'cancelamento', 'convite_avaliacao']);
    expect(TIPOS.filter((t) => canalAposentado(t, 'email'))).toEqual([]);
  });

  it('sem e-mail: sem_email; no lembrete desviado, limite_mensal; por WhatsApp o e-mail não importa', () => {
    const nao = (erroCodigo: string) => ({ acao: 'terminal', estado: 'nao_enviada', erroCodigo });
    expect(decidirElegibilidade(base({ email: null }))).toEqual(nao('sem_email'));
    expect(decidirElegibilidade(base({ email: '' }))).toEqual(nao('sem_email'));
    expect(decidirElegibilidade(base({ tipo: 'lembrete', email: null, limiteAtingido: true }))).toEqual(nao('limite_mensal'));
    expect(decidirElegibilidade(base({ tipo: 'lembrete', canal: 'whatsapp', email: null }))).toEqual({ acao: 'enviar' });
    // consentimento vence o destinatário
    expect(decidirElegibilidade(base({ email: null, consentimentoMensagens: false }))).toEqual(nao('sem_consentimento'));
  });
});

describe('conferirVigencia (D-050 RN-30; M-4)', () => {
  const it_ = (revisao: number, status: 'confirmado' | 'cancelado' | 'concluido' | 'nao_compareceu') => ({ revisao, status });

  it('confirmacao: vigente enquanto o status derivado é confirmado, qualquer revisão (RN-27/RN-31)', () => {
    expect(conferirVigencia('confirmacao', { revisao: 0 }, { status: 'confirmado', itens: [it_(3, 'confirmado')] })).toBe('vigente');
    for (const status of ['cancelado', 'concluido', 'nao_compareceu'] as const) {
      expect(conferirVigencia('confirmacao', { revisao: 0 }, { status, itens: [it_(0, 'confirmado')] })).toBe('obsoleta');
    }
  });

  it('remarcacao: existe item com a revisão da mensagem e ainda confirmado', () => {
    const r = { status: 'confirmado' as const, itens: [it_(0, 'confirmado'), it_(2, 'confirmado'), it_(3, 'cancelado')] };
    expect(conferirVigencia('remarcacao', { revisao: 2 }, r)).toBe('vigente');
    // remarcação posterior do mesmo item: a anterior (rev 1) já não tem item na revisão 1 (CA-40)
    expect(conferirVigencia('remarcacao', { revisao: 1 }, r)).toBe('obsoleta');
    // o item da revisão 3 foi cancelado
    expect(conferirVigencia('remarcacao', { revisao: 3 }, r)).toBe('obsoleta');
    expect(conferirVigencia('remarcacao', { revisao: 2 }, { status: 'concluido', itens: [it_(2, 'concluido')] })).toBe('obsoleta');
  });

  it('cancelamento: existe item com a revisão da mensagem ainda cancelado (CA-38: rev 1 e rev 2 vigentes)', () => {
    const r = { status: 'cancelado' as const, itens: [it_(1, 'cancelado'), it_(2, 'cancelado')] };
    expect(conferirVigencia('cancelamento', { revisao: 1 }, r)).toBe('vigente');
    expect(conferirVigencia('cancelamento', { revisao: 2 }, r)).toBe('vigente');
    expect(conferirVigencia('cancelamento', { revisao: 3 }, r)).toBe('obsoleta');
    expect(conferirVigencia('cancelamento', { revisao: 1 }, { status: 'confirmado', itens: [it_(1, 'confirmado')] })).toBe('obsoleta');
  });

  it('convite_avaliacao: só status derivado concluido', () => {
    expect(conferirVigencia('convite_avaliacao', { revisao: 0 }, { status: 'concluido', itens: [it_(3, 'concluido')] })).toBe('vigente');
    expect(conferirVigencia('convite_avaliacao', { revisao: 0 }, { status: 'confirmado', itens: [it_(0, 'concluido')] })).toBe('obsoleta');
    expect(conferirVigencia('convite_avaliacao', { revisao: 0 }, { status: 'nao_compareceu', itens: [] })).toBe('obsoleta');
  });

  it('lembrete: reserva confirmada e nenhum item confirmado com revisão maior (D-056 L-7)', () => {
    const v = (revisao: number, itens: ReturnType<typeof it_>[], status: 'confirmado' | 'cancelado' | 'concluido' = 'confirmado') =>
      conferirVigencia('lembrete', { revisao }, { status, itens });
    expect(v(0, [it_(0, 'confirmado')])).toBe('vigente');
    // cancelar um item (revisão 1) mantém o lembrete da revisão 0
    expect(v(0, [it_(0, 'confirmado'), it_(1, 'cancelado')])).toBe('vigente');
    expect(v(2, [it_(1, 'confirmado')])).toBe('vigente');
    // remarcar um item o torna obsoleto
    expect(v(0, [it_(0, 'confirmado'), it_(1, 'confirmado')])).toBe('obsoleta');
    expect(v(0, [it_(1, 'cancelado')], 'cancelado')).toBe('obsoleta');
    expect(v(0, [it_(0, 'concluido')], 'concluido')).toBe('obsoleta');
  });

  it('reserva sem itens: remarcação e cancelamento são obsoletos', () => {
    expect(conferirVigencia('remarcacao', { revisao: 0 }, { status: 'confirmado', itens: [] })).toBe('obsoleta');
    expect(conferirVigencia('cancelamento', { revisao: 0 }, { status: 'cancelado', itens: [] })).toBe('obsoleta');
  });
});
