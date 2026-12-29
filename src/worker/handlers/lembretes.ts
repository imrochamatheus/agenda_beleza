import { varrerLembretes } from '@/server/mensagens/lembretes';
import type { DependenciasLembretes } from '@/server/mensagens/lembretes';
import { FILA } from '@/server/queue/filas';

import { antecedenciaLembreteMs } from '../antecedencia-lembrete';
import { definirHandler } from './tipos';

export type DependenciasHandlerLembretes = Pick<DependenciasLembretes, 'sistema' | 'enfileirar' | 'log'> & {
  agora?: () => Date;
  antecedenciaLembreteMs?: () => number;
};

/**
 * Varredura dos lembretes de horário (D-056 L-1), a cada 5 min: nada é agendado ao marcar, então
 * cancelamento e remarcação valem por construção. O envio é da fila `whatsapp-reserva`.
 */
export function criarLembretes(deps: DependenciasHandlerLembretes = {}) {
  return definirHandler(FILA.lembretes, {
    cron: '*/5 * * * *',
    async processar(_payload, ctx) {
      await varrerLembretes((deps.agora ?? (() => new Date()))(), {
        antecedenciaMs: (deps.antecedenciaLembreteMs ?? antecedenciaLembreteMs)(),
        sistema: deps.sistema,
        enfileirar: deps.enfileirar,
        log: deps.log ?? ((evento, campos) => ctx.log(evento, campos)),
        sinal: ctx.sinal,
      });
    },
  });
}

export const lembretes = criarLembretes();
