import { validarEnv } from '@/server/env';
import type { PortaEmail } from '@/server/integrations/email/port';
import { ErroEnvioEmail, ErroValidacaoEmail } from '@/server/integrations/email/port';
import { repos } from '@/server/repos';
import type { DadosDoAviso } from '@/server/repos/remarcacao-cliente';
import { contextoDeSistema } from '@/server/tenant/context';

import { montarEmailDeRemarcacao } from './email';

/** Mensagem fixa, sem causa: o erro do provedor nunca chega à tabela de jobs. */
export class ErroAvisoReagendado extends Error {
  constructor() {
    super('aviso de remarcação reagendado');
    this.name = 'ErroAvisoReagendado';
  }
}

export type DependenciasAviso = {
  email: () => PortaEmail;
  log: (evento: string, campos: Record<string, unknown>) => void;
  appUrl?: () => string;
  ler?: (salaoId: string, remarcacaoId: string) => Promise<DadosDoAviso | null>;
};

const lerPadrao = (salaoId: string, remarcacaoId: string) =>
  repos().remarcacoesCliente.lerAviso(contextoDeSistema(salaoId, 'aviso-remarcacao'), remarcacaoId);

/**
 * Envio do e-mail ao gestor pelo worker (D-058 RN-19). Sem linha ou sem e-mail confirmado: termina com log.
 * Recusa definitiva: log com o código e termina. Falha temporária ou desconhecida: `ErroAvisoReagendado`, para
 * o backoff do pg-boss. Os logs levam só ids e códigos.
 */
export async function enviarAvisoDeRemarcacao(d: { salaoId: string; remarcacaoId: string }, deps: DependenciasAviso): Promise<void> {
  try {
    const dados = await (deps.ler ?? lerPadrao)(d.salaoId, d.remarcacaoId);
    if (dados === null || dados.gestor === null) {
      deps.log('aviso_remarcacao.sem_destino', { ...d });
      return;
    }
    const appUrl = (deps.appUrl ?? (() => validarEnv(process.env).APP_URL))();
    const { assunto, texto } = montarEmailDeRemarcacao({ ...dados, gestor: dados.gestor }, appUrl);
    await deps.email().enviar({ para: dados.gestor.email, assunto, texto });
    deps.log('aviso_remarcacao.enviado', { ...d });
  } catch (e) {
    const codigo = e instanceof ErroValidacaoEmail ? 'mensagem_invalida' : e instanceof ErroEnvioEmail && !e.temporario ? e.codigo : null;
    if (codigo === null) throw new ErroAvisoReagendado();
    deps.log('aviso_remarcacao.falhou', { ...d, codigo });
  }
}
