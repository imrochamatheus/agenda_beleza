import type { Repos } from '@/server/repos';
import type { ContextoEscopado } from '@/server/tenant/context';

import { chaveDaMensagem } from './chave';
import { decidirCanal, decidirElegibilidade } from './elegibilidade';
import { mesCivil } from './limite-lembretes';
import type { ResultadoRegistro, TipoRegistravel } from './tipos';

/**
 * Outbox (RN-3, A-2): registra a mensagem DENTRO da transação do evento da reserva, sem rede e sem
 * fila. Quem chama grava itens e derivados primeiro (e incrementa `reserva.revisao` em remarcar item,
 * cancelar item e cancelar todos, D-050 RN-28), chama esta função com os `Repos` da mesma transação e,
 * depois do commit, passa o resultado a `enfileirarMensagens`. A revisão é DERIVADA da reserva:
 * `convite_avaliacao` = 0; `remarcacao` (exige ≥ 1) e `cancelamento` = `reserva.revisao`.
 *
 * `reservaItemId` (D-050 RN-29) só com `remarcacao`/`cancelamento` (senão RangeError); ausente = reserva
 * inteira ("cancelar todos"). D-050: NÃO substitui mais pendentes; o chamador chama
 * `r.mensagens.substituirNaoVigentes` depois de registrar (RN-31).
 *
 * `revisao` (D-056 D-2) só com `lembrete`, e obrigatória nele: é a devolvida pela reavaliação da varredura
 * (`revisaoParaLembrete`) na mesma transação. Relê-la aqui reabriria a corrida com uma remarcação.
 *
 * O canal é decidido aqui e gravado na linha (D-056 E-1): lembrete por WhatsApp até o limite do mês, o resto
 * por e-mail. `confirmacao` não é mais registrada (C-1): RangeError.
 *
 * Elegibilidade (RN-8) avaliada aqui: sem consentimento ou sem endereço nasce `nao_enviada`; cliente
 * anonimizada nasce `cancelada_anonimizacao`; nos dois casos não há job nem destinatário gravado. Outro salão →
 * NaoEncontrado (RN-13).
 */
export async function registrarMensagem(
  ctx: ContextoEscopado,
  e: { reservaId: string; tipo: TipoRegistravel; reservaItemId?: string | null; revisao?: number },
  agora: Date,
  r: Repos,
): Promise<ResultadoRegistro> {
  if ((e.tipo as string) === 'confirmacao') {
    throw new RangeError('confirmação não é mais registrada: a tela já confirma a reserva');
  }
  const reservaItemId = e.reservaItemId ?? null;
  if (reservaItemId !== null && e.tipo !== 'remarcacao' && e.tipo !== 'cancelamento') {
    throw new RangeError('reservaItemId só é aceito em remarcação ou cancelamento');
  }
  if (e.tipo === 'lembrete') {
    if (e.revisao === undefined || !Number.isInteger(e.revisao) || e.revisao < 0) {
      throw new RangeError('lembrete exige a revisão lida na reavaliação');
    }
  } else if (e.revisao !== undefined) {
    throw new RangeError('revisao só é aceita em lembrete');
  }
  const c = await r.mensagens.contextoDeRegistro(ctx, e.reservaId);

  let revisao = e.revisao ?? 0;
  if (e.tipo === 'remarcacao' || e.tipo === 'cancelamento') {
    if (c.reservaRevisao < 1) {
      throw new RangeError(`${e.tipo} exige reserva com revisão maior ou igual a 1`);
    }
    revisao = c.reservaRevisao;
  }

  // Só um lembrete que sairia de fato consulta o limite.
  const lembretesNoMes =
    e.tipo === 'lembrete' && c.consentimentoLembrete && !c.clienteAnonimizada
      ? await r.mensagens.contarLembretesNoMes(ctx, mesCivil(agora, c.fuso))
      : 0;
  const canal = decidirCanal(e.tipo, lembretesNoMes);

  const decisao = decidirElegibilidade({
    tipo: e.tipo,
    canal,
    clienteAnonimizada: c.clienteAnonimizada,
    telefone: c.telefone,
    email: c.email,
    consentimentoMensagens: c.consentimentoMensagens,
    consentimentoConvite: c.consentimentoConvite,
    consentimentoLembrete: c.consentimentoLembrete,
    limiteAtingido: e.tipo === 'lembrete' && canal === 'email',
  });

  const base = { reservaId: e.reservaId, reservaItemId, tipo: e.tipo, canal, revisao };
  const { criada, mensagem } = await r.mensagens.inserir(
    ctx,
    decisao.acao === 'enviar'
      ? { ...base, estado: 'pendente', erroCodigo: null, destinatario: canal === 'email' ? c.email : c.telefone }
      : { ...base, estado: decisao.estado, erroCodigo: decisao.erroCodigo, destinatario: null },
    agora,
  );

  return {
    criada,
    mensagemId: mensagem.id,
    tipo: mensagem.tipo,
    revisao: mensagem.revisao,
    estado: mensagem.estado,
    chave: chaveDaMensagem(e.reservaId, mensagem.tipo, mensagem.revisao),
    precisaEnfileirar: criada && mensagem.estado === 'pendente',
  };
}
