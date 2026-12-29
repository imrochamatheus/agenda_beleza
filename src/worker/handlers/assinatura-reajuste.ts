import { processarReajustes } from '@/server/assinatura/reajuste';
import type { DependenciasReajustes } from '@/server/assinatura/reajuste';
import { FILA } from '@/server/queue/filas';

import { definirHandler } from './tipos';

export type DependenciasAssinaturaReajuste = {
  agora?: () => Date;
  processar?: (agora: Date, deps: Pick<DependenciasReajustes, 'sinal' | 'log'>) => Promise<unknown>;
};

/** Fim da promoção (D-055): avisa o gestor e aplica o valor novo. De hora em hora, payload vazio; o relógio entra só aqui. */
export function criarAssinaturaReajuste(deps: DependenciasAssinaturaReajuste = {}) {
  return definirHandler(FILA.assinaturaReajuste, {
    cron: '17 * * * *',
    async processar(_payload, ctx) {
      const agora = (deps.agora ?? (() => new Date()))();
      await (deps.processar ?? processarReajustes)(agora, { sinal: ctx.sinal, log: (e, c) => ctx.log(e, c) });
    },
  });
}

export const assinaturaReajuste = criarAssinaturaReajuste();
