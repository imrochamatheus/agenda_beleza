import { describe, expect, it, vi } from 'vitest';

import type { PortaWhatsApp } from '@/server/integrations/whatsapp/port';
import { ErroEnvioTemporario } from '@/server/integrations/whatsapp/port';
import { ErroReenvioAgendado } from '@/server/mensagens/tipos';
import { gerarLinkRemarcacao } from '@/server/remarcacao-publica/link';
import type { RepoMensagemSistema } from '@/server/repos/mensagem-sistema';
import type { ResultadoInicio } from '@/server/repos/tipos';

import type { ContextoJob } from './tipos';
import { criarWhatsappReserva } from './whatsapp-reserva';

// O gerador real lê o banco; aqui só interessa que o handler o usa por padrão.
vi.mock('@/server/remarcacao-publica/link', () => ({ gerarLinkRemarcacao: vi.fn(async () => 'https://plim.exemplo/s/remarcar/abc') }));

const ID = '6f1c2b8e-3d4a-4b5c-9d6e-7f8091a2b3c4';
const RESERVA = '5d2a9b1c-3e4f-4a5b-8c6d-7e8f9a0b1c2d';

function ctx(tentativa: number, tentativasMaximas = 5) {
  const log = vi.fn<ContextoJob['log']>();
  const c: ContextoJob = { id: 'j', fila: 'whatsapp-reserva', tentativa, tentativasMaximas, agendadoPara: new Date(), sinal: new AbortController().signal, log };
  return { c, log };
}

function sistema(): { sistema: RepoMensagemSistema; fechamentos: unknown[] } {
  const fechamentos: unknown[] = [];
  const inicio: ResultadoInicio = {
    resultado: 'enviar', tentativaId: 't', numero: 1, destino: { canal: 'whatsapp', endereco: '+5511987654321' }, tipo: 'lembrete', revisao: 0, reservaId: RESERVA,
    contexto: {
      tipo: 'lembrete', canal: 'whatsapp', mensagemRevisao: 0, reservaId: RESERVA, reserva: { revisao: 0, status: 'confirmado', inicio: new Date('2026-11-25T13:00:00Z') },
      itens: [{ inicio: new Date('2026-11-25T13:00:00Z'), fim: new Date('2026-11-25T13:30:00Z'), status: 'confirmado', revisao: 0, servicoNome: 'A', profissionalNome: 'P' }],
      salaoNome: 'S', salaoWhatsapp: '+5511912345678', salaoTelefone: null, slugAtual: 's', fuso: 'America/Sao_Paulo', clienteAnonimizada: false, telefone: '+5511987654321', email: null,
      consentimentoMensagens: true, consentimentoConvite: false, consentimentoLembrete: true,
    },
  };
  return {
    fechamentos,
    sistema: {
      localizar: async () => ({ salaoId: '0b0c5f6e-4a7d-4f0a-9a43-1f7f3c1e2d10', estado: 'pendente' }),
      iniciarEnvio: async () => inicio,
      concluirEnvio: async (_s, _i, _t, r) => {
        fechamentos.push(r);
        return true;
      },
      listarPendentesAntigas: async () => [],
      listarCandidatasALembrete: async () => [],
      expirarEnviandoPresas: async () => 0,
    },
  };
}

describe('whatsapp-reserva (D-024)', () => {
  it('sucesso: conclui sem lançar e registra pelo log do contexto', async () => {
    const s = sistema();
    const porta: PortaWhatsApp = { enviarModelo: async () => ({ provedorMensagemId: 'w' }) };
    const h = criarWhatsappReserva({ sistema: s.sistema, whatsapp: () => porta });
    const { c, log } = ctx(1);
    await expect(h.processar({ mensagemId: ID }, c)).resolves.toBeUndefined();
    expect(s.fechamentos).toEqual([{ resultado: 'sucesso', provedorMensagemId: 'w' }]);
    expect(log).toHaveBeenCalledWith('mensagem.enviada', expect.objectContaining({ mensagemId: ID, estado: 'enviada' }));
  });

  it('por padrão, o lembrete leva o link de remarcar da D-058', async () => {
    const enviarModelo = vi.fn<PortaWhatsApp['enviarModelo']>(async () => ({ provedorMensagemId: 'w' }));
    await criarWhatsappReserva({ sistema: sistema().sistema, whatsapp: () => ({ enviarModelo }) }).processar({ mensagemId: ID }, ctx(1).c);
    expect(gerarLinkRemarcacao).toHaveBeenLastCalledWith(expect.objectContaining({ tipo: 'sistema' }), RESERVA);
    expect(enviarModelo.mock.calls[0][0].parametros).toMatchObject({ contato: '(11) 91234-5678 ou mude pelo link https://plim.exemplo/s/remarcar/abc' });
  });

  it('falha temporária com tentativas restantes lança ErroReenvioAgendado (fixo, sem causa)', async () => {
    const s = sistema();
    const porta: PortaWhatsApp = { enviarModelo: async () => { throw new ErroEnvioTemporario('x'); } };
    const h = criarWhatsappReserva({ sistema: s.sistema, whatsapp: () => porta });
    const erro = await h.processar({ mensagemId: ID }, ctx(2, 5).c).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroReenvioAgendado);
    expect((erro as Error).cause).toBeUndefined();
    expect((erro as Error).message).toBe('Reenvio agendado pelo backoff da fila.');
  });

  it('última tentativa (tentativa = máximo) não lança: a mensagem vai a falhou', async () => {
    const s = sistema();
    const porta: PortaWhatsApp = { enviarModelo: async () => { throw new ErroEnvioTemporario('x'); } };
    const h = criarWhatsappReserva({ sistema: s.sistema, whatsapp: () => porta });
    await expect(h.processar({ mensagemId: ID }, ctx(5, 5).c)).resolves.toBeUndefined();
    expect(s.fechamentos).toEqual([expect.objectContaining({ estadoFinal: 'falhou' })]);
  });

  it('usa o relógio e o log injetados e o contrato da fila', async () => {
    const s = sistema();
    const agora = new Date('2026-01-01T00:00:00Z');
    const log = vi.fn();
    const h = criarWhatsappReserva({ sistema: s.sistema, whatsapp: () => ({ enviarModelo: async () => ({ provedorMensagemId: 'w' }) }), agora: () => agora, log });
    await h.processar({ mensagemId: ID }, ctx(1).c);
    expect(log).toHaveBeenCalled();
    expect(h.fila).toBe('whatsapp-reserva');
    expect(h.politica).toBe('exclusive');
    expect(h.cron).toBeUndefined();
  });
});
