import { criarRepoAgenda } from './agenda';
import type { RepoAgenda } from './agenda';
import { criarRepoAuditoria } from './auditoria';
import type { RepoAuditoria } from './auditoria';
import { criarRepoAssinatura } from './assinatura';
export { criarRepoWebhookSistema, repoWebhookSistema } from './webhook';
export type { RepoWebhookSistema } from './webhook';
import type { RepoAssinatura } from './assinatura';
import { criarRepoAvaliacao } from './avaliacao';
import type { RepoAvaliacao } from './avaliacao';
import { criarRepoBloqueio } from './bloqueio';
import type { RepoBloqueio } from './bloqueio';
import { criarRepoCliente } from './cliente';
import type { RepoCliente } from './cliente';
import { criarRepoConvite } from './convite';
import type { RepoConvite } from './convite';
import { criarRepoConsentimento } from './consentimento';
import type { RepoConsentimento } from './consentimento';
import { obterPrisma } from './db';
import { criarRepoDenuncia } from './denuncia';
import type { RepoDenuncia } from './denuncia';
import { criarRepoDisponibilidade } from './disponibilidade';
import type { RepoDisponibilidade } from './disponibilidade';
import { criarRepoFoto } from './foto';
import type { RepoFoto } from './foto';
import { criarRepoFuncionamento } from './funcionamento';
import type { RepoFuncionamento } from './funcionamento';
import { criarRepoMensagem } from './mensagem';
import type { RepoMensagem } from './mensagem';
import { criarRepoJornada } from './jornada';
import type { RepoJornada } from './jornada';
import { criarRepoProfissional } from './profissional';
import type { RepoProfissional } from './profissional';
import { criarRepoRemarcacaoCliente } from './remarcacao-cliente';
import type { RepoRemarcacaoCliente } from './remarcacao-cliente';
import { criarRepoReserva } from './reserva';
import type { RepoReserva } from './reserva';
import { criarRepoReservaAlteracao } from './reserva-alteracao';
import type { RepoReservaAlteracao } from './reserva-alteracao';
import { criarRepoSalao } from './salao';
import type { RepoSalao } from './salao';
import { criarRepoServico } from './servico';
import type { RepoServico } from './servico';
import type { Executor } from './transacao';

export type { RepoAgenda, RepoAssinatura, RepoAuditoria, RepoAvaliacao, RepoBloqueio, RepoCliente, RepoConsentimento, RepoConvite, RepoDenuncia, RepoDisponibilidade, RepoFoto, RepoFuncionamento, RepoJornada, RepoMensagem, RepoProfissional, RepoRemarcacaoCliente, RepoReserva, RepoReservaAlteracao, RepoSalao, RepoServico };

/** Repositórios de tenant: toda operação recebe ContextoEscopado e filtra salao_id (RN-8). */
export interface Repos {
  servicos: RepoServico;
  profissionais: RepoProfissional;
  clientes: RepoCliente;
  /** Consentimento por finalidade, versionado (D-023). */
  consentimentos: RepoConsentimento;
  reservas: RepoReserva;
  /** Remarcar, cancelar e marcar status (D-030). */
  reservasAlteracao: RepoReservaAlteracao;
  /** Remarcação pelo link da pessoa (D-058). */
  remarcacoesCliente: RepoRemarcacaoCliente;
  jornadas: RepoJornada;
  bloqueios: RepoBloqueio;
  /** Configurações, slugs e perfil do próprio salão (D-017, D-020). */
  saloes: RepoSalao;
  /** Horário de funcionamento do salão (D-020). */
  funcionamento: RepoFuncionamento;
  /** Fotos do salão (D-021). */
  fotos: RepoFoto;
  /** Leituras de agenda para o cálculo de disponibilidade (D-018): aceita também PublicoContext. */
  disponibilidade: RepoDisponibilidade;
  /** Convites de profissional por e-mail (D-039). */
  convites: RepoConvite;
  /** Mensagens de WhatsApp do salão (D-024): registro, substituição, reenvio e leitura. */
  mensagens: RepoMensagem;
  /** Leituras da agenda da equipe (D-028), somente leitura. */
  agenda: RepoAgenda;
  /** Avaliações verificadas e convites por link (D-032). */
  avaliacoes: RepoAvaliacao;
  /** Denúncias de avaliações e fila de moderação (D-035), de plataforma: recebe AdminContext. */
  denuncias: RepoDenuncia;
  /** Auditoria de plataforma, somente inserção (D-033): só `registrarAuditoria` a usa. */
  auditoria: RepoAuditoria;
  /** Assinatura do salão: trava, pagamentos e transições (D-037). */
  assinaturas: RepoAssinatura;
}

/** Conjunto ligado a um executor (cliente ou transação). Uso interno: emTransacao e repos(). */
export function criarRepos(db: Executor): Repos {
  return {
    servicos: criarRepoServico(db),
    profissionais: criarRepoProfissional(db),
    clientes: criarRepoCliente(db),
    consentimentos: criarRepoConsentimento(db),
    reservas: criarRepoReserva(db),
    reservasAlteracao: criarRepoReservaAlteracao(db),
    remarcacoesCliente: criarRepoRemarcacaoCliente(db),
    jornadas: criarRepoJornada(db),
    bloqueios: criarRepoBloqueio(db),
    saloes: criarRepoSalao(db),
    funcionamento: criarRepoFuncionamento(db),
    fotos: criarRepoFoto(db),
    disponibilidade: criarRepoDisponibilidade(db),
    convites: criarRepoConvite(db),
    mensagens: criarRepoMensagem(db),
    agenda: criarRepoAgenda(db),
    avaliacoes: criarRepoAvaliacao(db),
    denuncias: criarRepoDenuncia(db),
    auditoria: criarRepoAuditoria(db),
    assinaturas: criarRepoAssinatura(db),
  };
}

/** Conjunto ligado ao cliente padrão (DATABASE_URL, lida na chamada). */
export function repos(): Repos {
  return criarRepos(obterPrisma());
}
