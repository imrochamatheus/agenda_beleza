import { ErroEnvioEmail, ErroValidacaoEmail } from '@/server/integrations/email/port';
import type { PortaEmail } from '@/server/integrations/email/port';
import { ErroEnvioPermanente, ErroEnvioTemporario } from '@/server/integrations/whatsapp/port';
import type { PortaWhatsApp } from '@/server/integrations/whatsapp/port';
import { repoMensagemSistema } from '@/server/repos/mensagem-sistema';
import type { RepoMensagemSistema } from '@/server/repos/mensagem-sistema';
import type { ContextoDeEnvio, DecisaoDeEnvio } from '@/server/repos/tipos';
import { contextoDeSistema } from '@/server/tenant/context';

import { chaveDaMensagem } from './chave';
import { linkUtilizavel, montarContato } from './contato';
import { canalAposentado, conferirVigencia, decidirElegibilidade } from './elegibilidade';
import { montarEmail } from './emails';
import { montarParametros } from './parametros';
import { lembreteForaDoPrazo } from './prazo-lembrete';
import { CODIGOS_ERRO } from './tipos';
import type { GeradorLinkAvaliacao, GeradorLinkRemarcacao } from './tipos';

// Núcleo do envio (D-024 §3.7), testável sem pg-boss. Três tempos curtos e NENHUMA transação aberta
// durante a chamada ao adaptador (RN-17): T1 reivindica e decide, a porta é chamada, T2 fecha.

export type CamposDeLog = Record<string, string | number | null>;

export type DependenciasEnvio = {
  whatsapp: () => PortaWhatsApp;
  email: () => PortaEmail;
  /** Endereço da aplicação: contato de reserva quando o salão não tem telefone (D-056 E-4). */
  appUrl: () => string;
  /** Sem gerador, o `convite_avaliacao` falha como `link_indisponivel` (A-9). */
  gerarLink?: GeradorLinkAvaliacao;
  /** Opcional (D-056 C-6): sem ele, ou se falhar, a mensagem sai só com o contato do salão. */
  gerarLinkRemarcacao?: GeradorLinkRemarcacao;
  agora: () => Date;
  /** Antecedência do lembrete em ms (D-056): decide se ele ainda está no prazo. */
  antecedenciaLembreteMs: () => number;
  sistema?: RepoMensagemSistema;
  /** Só `mensagemId`, `tipo`, `canal`, `revisao`, `tentativa`, `estado`, `erroCodigo` (RN-22). */
  log: (evento: string, campos: CamposDeLog) => void;
};

/** `concluida`: o job termina; `reagendar`: o handler lança para o pg-boss repetir com backoff. */
export type ResultadoDoEnvio = 'concluida' | 'reagendar';

const ORIGEM = 'worker-mensagens';
const CODIGO_VALIDO = /^[a-z0-9_]{1,40}$/;
const DETALHE = {
  temporaria: 'falha temporária',
  permanente: 'falha permanente',
} as const;

/**
 * Decisão de T1 (função pura): cliente anonimizada vence; depois o canal aposentado (D-056 E-1); a vigência pelos itens lidos no envio
 * (D-050 RN-30); depois o prazo do lembrete (D-056 RN-9: nunca depois da hora nem atrasado demais, também
 * em retentativa e reenvio); depois o consentimento e o destinatário (RN-8). Usa a MESMA `decidirElegibilidade` do registro.
 */
export function decidirNoEnvio(c: ContextoDeEnvio, p: { agora: Date; antecedenciaMs: number }): DecisaoDeEnvio {
  const e = decidirElegibilidade({
    tipo: c.tipo,
    canal: c.canal,
    clienteAnonimizada: c.clienteAnonimizada,
    telefone: c.telefone,
    email: c.email,
    consentimentoMensagens: c.consentimentoMensagens,
    consentimentoConvite: c.consentimentoConvite,
    consentimentoLembrete: c.consentimentoLembrete,
  });
  if (e.acao === 'terminal' && e.estado === 'cancelada_anonimizacao') {
    return e;
  }
  if (canalAposentado(c.tipo, c.canal)) {
    return { acao: 'terminal', estado: 'nao_enviada', erroCodigo: CODIGOS_ERRO.canalDesativado };
  }
  if (conferirVigencia(c.tipo, { revisao: c.mensagemRevisao }, { status: c.reserva.status, itens: c.itens }) === 'obsoleta') {
    return { acao: 'terminal', estado: 'substituida', erroCodigo: CODIGOS_ERRO.obsoleta };
  }
  if (c.tipo === 'lembrete' && lembreteForaDoPrazo(c.reserva.inicio, p.agora, p.antecedenciaMs)) {
    return { acao: 'terminal', estado: 'nao_enviada', erroCodigo: CODIGOS_ERRO.foraDoPrazo };
  }
  return e;
}

function codigoDe(erro: { codigo: string }): string {
  return CODIGO_VALIDO.test(erro.codigo) ? erro.codigo : CODIGOS_ERRO.erroDesconhecido;
}

type Classificada = { permanente: boolean; erroCodigo: string };

/**
 * A-6: permanente só para `ErroEnvioPermanente` e o equivalente do e-mail; o resto é temporário. Credencial
 * de e-mail recusada é temporária embora a porta diga o contrário (D-056 E-3): é falha do operador, e uma
 * senha vencida não pode perder todos os avisos.
 */
export function classificar(erro: unknown): Classificada {
  if (erro instanceof ErroEnvioPermanente) return { permanente: true, erroCodigo: codigoDe(erro) };
  if (erro instanceof ErroEnvioTemporario) return { permanente: false, erroCodigo: codigoDe(erro) };
  if (erro instanceof ErroEnvioEmail) {
    const operador = erro.codigo === 'conexao' || erro.codigo === 'autenticacao';
    return { permanente: !operador && !erro.temporario, erroCodigo: `email_${erro.codigo}` };
  }
  if (erro instanceof ErroValidacaoEmail) {
    return { permanente: true, erroCodigo: erro.campo === 'para' ? 'email_invalido' : 'email_conteudo' };
  }
  return { permanente: false, erroCodigo: CODIGOS_ERRO.erroDesconhecido };
}

export async function enviarMensagem(
  mensagemId: string,
  tentativa: { atual: number; maxima: number },
  deps: DependenciasEnvio,
): Promise<ResultadoDoEnvio> {
  const sistema = deps.sistema ?? repoMensagemSistema();
  const alvo = await sistema.localizar(mensagemId);
  if (alvo === null) {
    deps.log('mensagem.nao_encontrada', { mensagemId });
    return 'concluida';
  }

  const agora = deps.agora();
  const inicio = await sistema.iniciarEnvio(alvo.salaoId, mensagemId, agora, (c) =>
    decidirNoEnvio(c, { agora, antecedenciaMs: deps.antecedenciaLembreteMs() }),
  );
  if (inicio.resultado === 'nao_reivindicada') {
    deps.log('mensagem.nao_reivindicada', { mensagemId, estado: alvo.estado });
    return 'concluida';
  }
  if (inicio.resultado === 'terminal') {
    deps.log('mensagem.encerrada', {
      mensagemId,
      tipo: inicio.tipo,
      canal: inicio.canal,
      revisao: inicio.revisao,
      estado: inicio.estado,
      erroCodigo: inicio.erroCodigo,
    });
    return 'concluida';
  }

  const { tentativaId, numero, destino, contexto: c } = inicio;
  const base = { mensagemId, tipo: inicio.tipo, canal: destino.canal, revisao: inicio.revisao, tentativa: numero };
  const chave = chaveDaMensagem(inicio.reservaId, inicio.tipo, inicio.revisao);

  // Chamada ao adaptador: só o que acontece até aqui pode virar "falha de envio". Um erro ao fechar o
  // sucesso (T2) NÃO pode ser tratado como falha: reenviaria o que já saiu (R-2); ele propaga, o job é
  // reentregue, não reivindica e a reconciliação fecha como resultado incerto.
  let provedorMensagemId: string;
  try {
    const { tipo } = inicio;
    if (tipo === 'confirmacao') throw new RangeError('confirmação não é mais enviada'); // T1 já a encerrou
    // Os links só existem nestas variáveis até a porta: nunca vão a log, a erro nem a gravação (RN-14).
    const link =
      tipo === 'convite_avaliacao' ? await produzirLink(deps.gerarLink, alvo.salaoId, inicio.reservaId) : undefined;
    const contato = montarContato({
      salaoWhatsapp: c.salaoWhatsapp,
      salaoTelefone: c.salaoTelefone,
      slugAtual: c.slugAtual,
      appUrl: deps.appUrl(),
      link:
        // Só no WhatsApp: o e-mail da cliente não é verificado, e o link permite alterar a reserva.
        destino.canal === 'whatsapp'
          ? await produzirLinkRemarcacao(deps.gerarLinkRemarcacao, alvo.salaoId, inicio.reservaId, () => deps.log('mensagem.link_remarcacao_falhou', { mensagemId }))
          : null,
    });
    const dados = { salaoNome: c.salaoNome, fuso: c.fuso, itens: c.itens, revisao: inicio.revisao, contato, link };
    if (destino.canal === 'email') {
      const r = await deps.email().enviar({ para: destino.endereco, ...montarEmail(tipo, dados) });
      provedorMensagemId = r.provedorId;
    } else {
      const r = await deps.whatsapp().enviarModelo({
        destinatarioE164: destino.endereco,
        modelo: 'lembrete',
        parametros: montarParametros(dados),
        chaveIdempotencia: chave,
      });
      provedorMensagemId = r.provedorMensagemId;
    }
  } catch (erro) {
    const { permanente, erroCodigo } = classificar(erro);
    const temRetentativa = !permanente && tentativa.atual < tentativa.maxima;
    const estadoFinal = temRetentativa ? 'pendente' : 'falhou';
    const escreveu = await sistema.concluirEnvio(
      alvo.salaoId,
      mensagemId,
      tentativaId,
      {
        resultado: 'falha',
        estadoFinal,
        erroCodigo,
        erroDetalhe: permanente ? DETALHE.permanente : DETALHE.temporaria,
      },
      deps.agora(),
    );
    deps.log(escreveu ? 'mensagem.tentativa_falhou' : 'mensagem.fechamento_ignorado', {
      ...base,
      estado: escreveu ? estadoFinal : null,
      erroCodigo,
    });
    return escreveu && temRetentativa ? 'reagendar' : 'concluida';
  }

  const escreveu = await sistema.concluirEnvio(
    alvo.salaoId,
    mensagemId,
    tentativaId,
    { resultado: 'sucesso', provedorMensagemId },
    deps.agora(),
  );
  deps.log(escreveu ? 'mensagem.enviada' : 'mensagem.fechamento_ignorado', {
    ...base,
    estado: escreveu ? 'enviada' : null,
  });
  return 'concluida';
}

async function produzirLink(gerar: GeradorLinkAvaliacao | undefined, salaoId: string, reservaId: string): Promise<string> {
  if (!gerar) {
    throw new ErroEnvioPermanente(CODIGOS_ERRO.linkIndisponivel);
  }
  let link: unknown;
  try {
    link = await gerar(contextoDeSistema(salaoId, ORIGEM), reservaId);
  } catch {
    // A causa pode conter o link ou dados pessoais: descartada (RN-14, RN-22).
    throw new ErroEnvioPermanente(CODIGOS_ERRO.linkIndisponivel);
  }
  if (typeof link !== 'string' || link.trim() === '') {
    throw new ErroEnvioPermanente(CODIGOS_ERRO.linkIndisponivel);
  }
  return link;
}

/** Nunca falha a mensagem: o lembrete é útil mesmo sem o link. Avisa que o gerador falhou, sem a causa, que pode conter o link. */
async function produzirLinkRemarcacao(
  gerar: GeradorLinkRemarcacao | undefined,
  salaoId: string,
  reservaId: string,
  aoFalhar: () => void,
): Promise<string | null> {
  if (!gerar) return null;
  try {
    return linkUtilizavel(await gerar(contextoDeSistema(salaoId, ORIGEM), reservaId));
  } catch {
    aoFalhar();
    return null;
  }
}
