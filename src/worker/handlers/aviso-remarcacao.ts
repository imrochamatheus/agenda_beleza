import { integracoes } from '@/server/integrations/registry';
import { FILA } from '@/server/queue/filas';
import { enviarAvisoDeRemarcacao } from '@/server/remarcacao-publica/aviso';
import type { DependenciasAviso } from '@/server/remarcacao-publica/aviso';

import { definirHandler } from './tipos';

/** E-mail ao gestor depois de uma remarcação pelo link (D-058). Payload só com ids. */
export function criarAvisoRemarcacao(deps: Partial<DependenciasAviso> = {}) {
  return definirHandler(FILA.avisoRemarcacao, {
    async processar(payload, ctx) {
      await enviarAvisoDeRemarcacao(payload, {
        ...deps,
        email: deps.email ?? (() => integracoes().email),
        log: deps.log ?? ((evento, campos) => ctx.log(evento, campos)),
      });
    },
  });
}

export const avisoRemarcacao = criarAvisoRemarcacao();
