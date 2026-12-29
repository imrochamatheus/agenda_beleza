import { ROTAS } from '@/config/navegacao';
import { politicaDeOperacao } from '@/server/assinatura/politica-operacao';
import { segredoDeAvaliacao } from '@/server/avaliacoes/config';
import { validarEnv } from '@/server/env';
import { repos } from '@/server/repos';
import type { SistemaContext } from '@/server/tenant/context';
import type { PoliticaOperacao } from '@/server/tenant/politica';

import { avaliarSituacao } from './situacao';
import { gerarTokenRemarcacao } from './token';

export type DependenciasDoLink = {
  agora?: () => Date;
  segredo?: () => string;
  appUrl?: () => string;
  politica?: PoliticaOperacao;
};

/**
 * URL individual para ver e remarcar a reserva (D-058 RN-2), com o slug atual e sempre a mesma. null se a
 * reserva não existe no salão ou não dá para remarcar por prazo, status, anonimização ou situação do salão.
 * Oferta do serviço e limite do dia mudam com o tempo e não impedem o link. O valor só pode viver em memória:
 * nunca em log, job nem coluna.
 */
export async function gerarLinkRemarcacao(ctx: SistemaContext, reservaId: string, deps: DependenciasDoLink = {}): Promise<string | null> {
  const agora = (deps.agora ?? (() => new Date()))();
  const estado = await repos().remarcacoesCliente.lerEstado(ctx, reservaId, agora);
  if (estado === null) return null;
  const { permitido } = await (deps.politica ?? politicaDeOperacao)(ctx, 'agendar', agora);
  const s = avaliarSituacao(estado, { agora, podeAgendar: permitido });
  if (s.situacao === 'invalido') return null;
  if (s.situacao === 'so_consulta' && s.causa !== 'oferta' && s.causa !== 'limite_diario') return null;

  const slug = await repos().saloes.slugAtual(ctx);
  const token = gerarTokenRemarcacao((deps.segredo ?? (() => segredoDeAvaliacao()))(), ctx.salaoId, estado.reservaId);
  const appUrl = (deps.appUrl ?? (() => validarEnv(process.env).APP_URL))().replace(/\/+$/, '');
  return `${appUrl}${ROTAS.remarcar(slug, token)}`;
}
