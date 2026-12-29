import { describe, expect, it, vi } from 'vitest';

import type { Repos } from '@/server/repos';
import type { ContextoDeRegistroDTO, NovaMensagem } from '@/server/repos/tipos';
import { contextoDeSistema } from '@/server/tenant/context';

import { registrarMensagem } from './registrar';
import type { TipoMensagem } from './tipos';

const SALAO = '0b0c5f6e-4a7d-4f0a-9a43-1f7f3c1e2d10';
const RESERVA = '5d2a9b1c-3e4f-4a5b-8c6d-7e8f9a0b1c2d';
const ctx = contextoDeSistema(SALAO, 'teste');
const AGORA = new Date('2026-11-21T12:00:00Z');

function montar(c: Partial<ContextoDeRegistroDTO> = {}, criada = true) {
  const chamadas: string[] = [];
  const inseridas: NovaMensagem[] = [];
  const mensagens = {
    contextoDeRegistro: vi.fn(async () => {
      chamadas.push('contexto');
      return { reservaRevisao: 0, reservaStatus: 'confirmado', clienteAnonimizada: false, telefone: '+5511987654321', consentimentoMensagens: true, consentimentoConvite: true, consentimentoLembrete: true, ...c } as ContextoDeRegistroDTO;
    }),
    inserir: vi.fn(async (_c: unknown, d: NovaMensagem) => {
      chamadas.push('inserir');
      inseridas.push(d);
      return { criada, mensagem: { id: 'm1', reservaId: d.reservaId, reservaItemId: d.reservaItemId ?? null, tipo: d.tipo, revisao: d.revisao, estado: d.estado, erroCodigo: d.erroCodigo } };
    }),
    substituirNaoVigentes: vi.fn(async () => {
      chamadas.push('substituir');
      return 0;
    }),
  };
  return { r: { mensagens } as unknown as Repos, mensagens, chamadas, inseridas };
}
const ITEM = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const registrar = (m: ReturnType<typeof montar>, tipo: TipoMensagem, reservaItemId?: string | null) =>
  registrarMensagem(ctx, { reservaId: RESERVA, tipo, reservaItemId }, AGORA, m.r);

describe('registrarMensagem: revisão derivada (RN-2, A-2)', () => {
  it.each([
    ['confirmacao', 3, 0],
    ['convite_avaliacao', 3, 0],
    ['remarcacao', 3, 3],
    ['cancelamento', 3, 3],
  ] as const)('%s com reserva.revisao=%d grava revisão %d', async (tipo, reservaRevisao, esperada) => {
    const m = montar({ reservaRevisao });
    const r = await registrar(m, tipo);
    expect(m.inseridas[0]).toMatchObject({ tipo, revisao: esperada, estado: 'pendente', destinatarioE164: '+5511987654321' });
    expect(r).toEqual({ criada: true, mensagemId: 'm1', tipo, revisao: esperada, estado: 'pendente', chave: `${RESERVA}:${tipo}:${esperada}`, precisaEnfileirar: true });
  });

  it.each(['remarcacao', 'cancelamento'] as const)('%s com reserva.revisao 0 é erro de programação (D-050 RN-28)', async (tipo) => {
    const m = montar({ reservaRevisao: 0 });
    await expect(registrar(m, tipo)).rejects.toThrow(RangeError);
    expect(m.mensagens.inserir).not.toHaveBeenCalled();
  });
});

describe('registrarMensagem: lembrete (D-056 D-2)', () => {
  const lembrar = (m: ReturnType<typeof montar>, revisao?: number, reservaItemId?: string) =>
    registrarMensagem(ctx, { reservaId: RESERVA, tipo: 'lembrete', revisao, reservaItemId }, AGORA, m.r);

  it('grava a revisão recebida da reavaliação, nunca a da reserva', async () => {
    const m = montar({ reservaRevisao: 5 });
    const r = await lembrar(m, 2);
    expect(m.inseridas[0]).toMatchObject({ tipo: 'lembrete', revisao: 2, reservaItemId: null, estado: 'pendente', destinatarioE164: '+5511987654321' });
    expect(r).toMatchObject({ chave: `${RESERVA}:lembrete:2`, precisaEnfileirar: true });
  });

  it('sem aceite que cite o lembrete nasce nao_enviada, sem telefone e sem job (CA-19)', async () => {
    const m = montar({ consentimentoLembrete: false });
    const r = await lembrar(m, 0);
    expect(m.inseridas[0]).toMatchObject({ estado: 'nao_enviada', erroCodigo: 'sem_consentimento_lembrete', destinatarioE164: null });
    expect(r.precisaEnfileirar).toBe(false);
  });

  it.each([undefined, -1, 1.5, Number.NaN])('revisão %s é RangeError antes do banco', async (revisao) => {
    const m = montar();
    await expect(lembrar(m, revisao)).rejects.toThrow(RangeError);
    expect(m.chamadas).toEqual([]);
  });

  it('com item, ou revisão em outro tipo, é RangeError antes do banco', async () => {
    const m = montar({ reservaRevisao: 1 });
    await expect(lembrar(m, 0, ITEM)).rejects.toThrow(RangeError);
    for (const tipo of ['confirmacao', 'remarcacao', 'cancelamento', 'convite_avaliacao'] as const) {
      await expect(registrarMensagem(ctx, { reservaId: RESERVA, tipo, revisao: 1 }, AGORA, m.r)).rejects.toThrow(RangeError);
    }
    expect(m.chamadas).toEqual([]);
  });
});

describe('registrarMensagem: elegibilidade (RN-8; CA-13, CA-14)', () => {
  it('sem consentimento → nao_enviada sem telefone e sem enfileirar', async () => {
    const m = montar({ consentimentoMensagens: false });
    const r = await registrar(m, 'confirmacao');
    expect(m.inseridas[0]).toEqual({ reservaId: RESERVA, reservaItemId: null, tipo: 'confirmacao', revisao: 0, estado: 'nao_enviada', erroCodigo: 'sem_consentimento', destinatarioE164: null });
    expect(r).toMatchObject({ estado: 'nao_enviada', precisaEnfileirar: false, criada: true });
  });

  it('cliente anonimizada → cancelada_anonimizacao', async () => {
    const m = montar({ clienteAnonimizada: true, telefone: null, reservaRevisao: 1 });
    const r = await registrar(m, 'cancelamento', ITEM);
    expect(m.inseridas[0]).toMatchObject({ estado: 'cancelada_anonimizacao', destinatarioE164: null, erroCodigo: null });
    expect(r.precisaEnfileirar).toBe(false);
  });

  it('convite: só a finalidade do convite vale', async () => {
    const m = montar({ consentimentoMensagens: true, consentimentoConvite: false });
    expect((await registrar(m, 'convite_avaliacao')).estado).toBe('nao_enviada');
  });
});

describe('registrarMensagem: item (D-050 RN-29) e substituição fora (RN-31)', () => {
  it.each(['remarcacao', 'cancelamento'] as const)('%s de um item grava o reservaItemId', async (tipo) => {
    const m = montar({ reservaRevisao: 2 });
    const r = await registrar(m, tipo, ITEM);
    expect(m.inseridas[0]).toMatchObject({ reservaId: RESERVA, reservaItemId: ITEM, tipo, revisao: 2, estado: 'pendente' });
    expect(r.chave).toBe(`${RESERVA}:${tipo}:2`);
  });

  it('cancelamento sem item ("cancelar todos") grava reservaItemId null', async () => {
    const m = montar({ reservaRevisao: 4 });
    await registrar(m, 'cancelamento');
    expect(m.inseridas[0]).toMatchObject({ reservaItemId: null, revisao: 4 });
  });

  it.each(['confirmacao', 'convite_avaliacao'] as const)('%s com reservaItemId é RangeError antes de ler o banco', async (tipo) => {
    const m = montar({ reservaRevisao: 2 });
    await expect(registrar(m, tipo, ITEM)).rejects.toThrow(RangeError);
    expect(m.chamadas).toEqual([]);
  });

  it.each(['confirmacao', 'remarcacao', 'cancelamento', 'convite_avaliacao'] as const)(
    '%s não substitui nada (é do chamador, via substituirNaoVigentes)',
    async (tipo) => {
      const m = montar({ reservaRevisao: 1 });
      await registrar(m, tipo);
      expect(m.chamadas).toEqual(['contexto', 'inserir']);
      expect(m.mensagens.substituirNaoVigentes).not.toHaveBeenCalled();
    },
  );

  it('linha já existente (criada=false): não manda enfileirar', async () => {
    const m = montar({ reservaRevisao: 1 }, false);
    const r = await registrar(m, 'remarcacao', ITEM);
    expect(r).toMatchObject({ criada: false, precisaEnfileirar: false });
  });
});
