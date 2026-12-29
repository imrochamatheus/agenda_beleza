import type {
  CanalMensagem as CanalMensagemPrisma,
  EstadoMensagem as EstadoMensagemPrisma,
  TipoMensagem as TipoMensagemPrisma,
} from '@/generated/prisma/enums';
import type { SistemaContext } from '@/server/tenant/context';

// Contratos client-safe do pipeline de mensagens da reserva (D-024 §3.2). Sem I/O.

/** Iguais ao enum do banco (conferido abaixo). */
export type TipoMensagem = 'confirmacao' | 'remarcacao' | 'cancelamento' | 'convite_avaliacao' | 'lembrete';
/** `confirmacao` só existe em linhas antigas: a tela já confirma a reserva (D-056 C-1). */
export type TipoRegistravel = Exclude<TipoMensagem, 'confirmacao'>;
/** Decidido no registro e gravado na linha; o envio nunca o troca (D-056 E-1, CB-8). */
export type CanalMensagem = 'whatsapp' | 'email';
export type EstadoMensagem =
  | 'pendente'
  | 'enviando'
  | 'enviada'
  | 'falhou'
  | 'nao_enviada'
  | 'substituida'
  | 'cancelada_anonimizacao';

// Asserções de tipo: o typecheck falha se as uniões divergirem dos enums do Prisma.
type Igual<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Verdadeiro<T extends true> = T;
export type TipoMensagemEquivaleAoEnum = Verdadeiro<Igual<TipoMensagem, TipoMensagemPrisma>>;
export type CanalMensagemEquivaleAoEnum = Verdadeiro<Igual<CanalMensagem, CanalMensagemPrisma>>;
export type EstadoMensagemEquivaleAoEnum = Verdadeiro<Igual<EstadoMensagem, EstadoMensagemPrisma>>;

/** Estados dos quais a mensagem nunca mais sai (RN-1); `falhou` só sai por reenvio manual. */
export const ESTADOS_FINAIS: readonly EstadoMensagem[] = [
  'enviada',
  'nao_enviada',
  'substituida',
  'cancelada_anonimizacao',
];

/** `erro_codigo` produzido por esta demanda; os demais vêm da porta (conjunto fechado). */
export const CODIGOS_ERRO = {
  semConsentimento: 'sem_consentimento',
  obsoleta: 'obsoleta',
  substituida: 'substituida',
  resultadoIncerto: 'resultado_incerto',
  linkIndisponivel: 'link_indisponivel',
  erroDesconhecido: 'erro_desconhecido',
  foraDoPrazo: 'fora_do_prazo',
  semConsentimentoLembrete: 'sem_consentimento_lembrete',
  /** Canal e-mail e cliente sem endereço (D-056 C-3). */
  semEmail: 'sem_email',
  /** Lembrete desviado para e-mail pelo limite do mês, sem endereço (D-056 C-4). */
  limiteMensal: 'limite_mensal',
  /** Linha antiga de WhatsApp de um tipo que hoje vai por e-mail ou não é mais enviado (D-056 E-1). */
  canalDesativado: 'canal_desativado',
} as const;

export type ResultadoRegistro = {
  criada: boolean;
  mensagemId: string;
  tipo: TipoMensagem;
  revisao: number;
  estado: EstadoMensagem;
  /** `reserva:tipo:revisao`. */
  chave: string;
  /** `criada && estado === 'pendente'`: só estas vão à fila. */
  precisaEnfileirar: boolean;
};

export type ResultadoReenvio =
  | { resultado: 'reenfileirada'; mensagemId: string; chave: string }
  | { resultado: 'recusada'; motivo: 'nao_falhou' | 'obsoleta' | 'cliente_anonimizada' };

/** Situação de envio para a E7.3: nunca traz destinatário, parâmetros nem id do provedor (RN-23). */
export type MensagemDaReservaDTO = {
  id: string;
  /** D-050: item da mensagem (null = reserva inteira). */
  reservaItemId: string | null;
  tipo: TipoMensagem;
  canal: CanalMensagem;
  revisao: number;
  estado: EstadoMensagem;
  enviadaEm: Date | null;
  erroCodigo: string | null;
  tentativas: number;
  ultimaTentativaEm: Date | null;
};

/**
 * Produz o link do convite de avaliação no envio (RN-14). O valor só existe em memória entre o
 * gerador e a porta: nunca vai a log, parâmetros gravados, tentativa, erro nem payload do job.
 */
export type GeradorLinkAvaliacao = (ctx: SistemaContext, reservaId: string) => Promise<string>;

/**
 * Link para a cliente remarcar (D-056 C-6; quem liga é a D-058). `null` ou erro = a mensagem sai só com o
 * contato do salão. Como o do convite, o link vive só em memória.
 */
export type GeradorLinkRemarcacao = (ctx: SistemaContext, reservaId: string) => Promise<string | null>;

/** Pedido de reagendamento ao pg-boss: mensagem fixa, nunca carrega a causa (RN-22). */
export class ErroReenvioAgendado extends Error {
  constructor() {
    super('Reenvio agendado pelo backoff da fila.');
    this.name = 'ErroReenvioAgendado';
  }
}
