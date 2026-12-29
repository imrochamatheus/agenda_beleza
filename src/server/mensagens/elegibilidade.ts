import { LIMITE_LEMBRETES_WHATSAPP_MES } from '@/config/lembretes';
import type { StatusReserva } from '@/server/repos/tipos';

import { CODIGOS_ERRO } from './tipos';
import type { CanalMensagem, TipoMensagem, TipoRegistravel } from './tipos';

// Regras puras, sem I/O (D-024 §3.3). Mesma função no registro e no envio (A-1).

export type EntradaElegibilidade = {
  tipo: TipoMensagem;
  canal: CanalMensagem;
  clienteAnonimizada: boolean;
  telefone: string | null;
  email: string | null;
  /** Consentimento vigente da finalidade `mensagens_reserva`. */
  consentimentoMensagens: boolean;
  /** Consentimento vigente da finalidade `convite_avaliacao`. */
  consentimentoConvite: boolean;
  /** Aceite de `mensagens_reserva` numa versão que já citava o lembrete (D-056 L-9). */
  consentimentoLembrete: boolean;
  /** Só no registro: o lembrete foi para o e-mail porque o limite do mês acabou (D-056 C-4). */
  limiteAtingido?: boolean;
};

export type Decisao =
  | { acao: 'enviar' }
  | {
      acao: 'terminal';
      estado: 'nao_enviada' | 'cancelada_anonimizacao';
      erroCodigo: string | null;
    };

/**
 * Hoje só o lembrete sai por WhatsApp. Uma linha `whatsapp` de outro tipo é anterior à D-056 e não é mais
 * enviada (E-1), nem por reenvio.
 */
export const canalAposentado = (tipo: TipoMensagem, canal: CanalMensagem): boolean =>
  canal === 'whatsapp' && tipo !== 'lembrete';

/** Canal de uma mensagem nova (D-056 C-1, C-4). `lembretesNoMes`: os que já saíram ou vão sair por WhatsApp. */
export function decidirCanal(tipo: TipoRegistravel, lembretesNoMes: number): CanalMensagem {
  return tipo === 'lembrete' && lembretesNoMes < LIMITE_LEMBRETES_WHATSAPP_MES ? 'whatsapp' : 'email';
}

const naoEnviada = (erroCodigo: string): Decisao => ({ acao: 'terminal', estado: 'nao_enviada', erroCodigo });

/**
 * RN-8/RN-12, nesta ordem: anonimizada (ou sem telefone) → `cancelada_anonimizacao`; sem o consentimento da
 * finalidade do tipo → `sem_consentimento` (no lembrete, código próprio, D-056 D-5); canal e-mail sem
 * endereço → `sem_email`, ou `limite_mensal` no lembrete desviado do WhatsApp.
 */
export function decidirElegibilidade(e: EntradaElegibilidade): Decisao {
  if (e.clienteAnonimizada || e.telefone === null) {
    return { acao: 'terminal', estado: 'cancelada_anonimizacao', erroCodigo: null };
  }
  if (e.tipo === 'lembrete') {
    if (!e.consentimentoLembrete) return naoEnviada(CODIGOS_ERRO.semConsentimentoLembrete);
  } else if (!(e.tipo === 'convite_avaliacao' ? e.consentimentoConvite : e.consentimentoMensagens)) {
    return naoEnviada(CODIGOS_ERRO.semConsentimento);
  }
  if (e.canal === 'email' && !e.email) {
    return naoEnviada(e.limiteAtingido ? CODIGOS_ERRO.limiteMensal : CODIGOS_ERRO.semEmail);
  }
  return { acao: 'enviar' };
}

/**
 * Vigência (D-050 RN-30, §3.7; dba.md M-4). Mesma regra de `PREDICADO_VIGENTE` (repos/mensagem.ts), com
 * teste de paridade: `confirmacao` → status derivado `confirmado` (sem comparar revisão: a confirmação é
 * montada no envio com o estado atual); `convite_avaliacao` → `concluido`; `remarcacao` → existe item com
 * `revisao = m.revisao` ainda `confirmado`; `cancelamento` → existe item com `revisao = m.revisao` ainda
 * `cancelado`. Uma remarcação posterior do mesmo item sobe a revisão do item e torna a anterior obsoleta.
 * `lembrete` (D-056 L-7) → status derivado `confirmado` e nenhum item `confirmado` com revisão maior: cancelar
 * um item mantém o lembrete; remarcar o torna obsoleto.
 */
export function conferirVigencia(
  tipo: TipoMensagem,
  m: { revisao: number },
  r: { status: StatusReserva; itens: readonly { revisao: number; status: StatusReserva }[] },
): 'vigente' | 'obsoleta' {
  const existeItem = (status: StatusReserva) => r.itens.some((i) => i.revisao === m.revisao && i.status === status);
  switch (tipo) {
    case 'confirmacao':
      return r.status === 'confirmado' ? 'vigente' : 'obsoleta';
    case 'convite_avaliacao':
      return r.status === 'concluido' ? 'vigente' : 'obsoleta';
    case 'remarcacao':
      return existeItem('confirmado') ? 'vigente' : 'obsoleta';
    case 'cancelamento':
      return existeItem('cancelado') ? 'vigente' : 'obsoleta';
    case 'lembrete':
      return r.status === 'confirmado' && !r.itens.some((i) => i.status === 'confirmado' && i.revisao > m.revisao)
        ? 'vigente'
        : 'obsoleta';
  }
}
