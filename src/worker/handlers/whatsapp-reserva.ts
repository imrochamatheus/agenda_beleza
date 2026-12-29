import { gerarLinkAvaliacao } from '@/server/avaliacoes/convite';
import { integracoes } from '@/server/integrations/registry';
import { enviarMensagem } from '@/server/mensagens/envio';
import type { DependenciasEnvio } from '@/server/mensagens/envio';
import { ErroReenvioAgendado } from '@/server/mensagens/tipos';
import { FILA } from '@/server/queue/filas';
import { gerarLinkRemarcacao } from '@/server/remarcacao-publica/link';

import { antecedenciaLembreteMs } from '../antecedencia-lembrete';
import { appUrl } from '../app-url';
import { definirHandler } from './tipos';

/**
 * Envio das mensagens de reserva (D-024), por WhatsApp ou e-mail conforme o canal da linha (D-056); o nome da
 * fila é o antigo de propósito: renomear perderia os jobs em voo. O payload `{ mensagemId }` já chega validado. O núcleo é
 * `enviarMensagem` (reivindicação atômica, tentativa por chamada, estado final). Falha temporária com
 * retentativas restantes devolve a mensagem a `pendente` e lança `ErroReenvioAgendado` (mensagem
 * fixa, sem causa) para o pg-boss reagendar com o backoff de `QUEUE_RETRY_*`; nos demais casos o job
 * termina `completed` e o estado oficial fica em `mensagem.estado`. Só escreve em `mensagem` e
 * `mensagem_tentativa`. Produção: portas do registro e os geradores reais dos links de avaliação (D-032) e de remarcação (D-058).
 */
export function criarWhatsappReserva(deps: Partial<DependenciasEnvio> = {}) {
  return definirHandler(FILA.whatsappReserva, {
    async processar({ mensagemId }, ctx) {
      const resultado = await enviarMensagem(
        mensagemId,
        { atual: ctx.tentativa, maxima: ctx.tentativasMaximas },
        {
          whatsapp: deps.whatsapp ?? (() => integracoes().whatsapp),
          email: deps.email ?? (() => integracoes().email),
          appUrl: deps.appUrl ?? appUrl,
          gerarLinkRemarcacao: deps.gerarLinkRemarcacao ?? gerarLinkRemarcacao,
          gerarLink: deps.gerarLink ?? gerarLinkAvaliacao,
          agora: deps.agora ?? (() => new Date()),
          antecedenciaLembreteMs: deps.antecedenciaLembreteMs ?? antecedenciaLembreteMs,
          sistema: deps.sistema,
          log: deps.log ?? ((evento, campos) => ctx.log(evento, campos)),
        },
      );
      if (resultado === 'reagendar') {
        throw new ErroReenvioAgendado();
      }
    },
  });
}

export const whatsappReserva = criarWhatsappReserva();
