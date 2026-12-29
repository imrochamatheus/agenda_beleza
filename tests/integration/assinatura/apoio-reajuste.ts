import { PRECO_MENSAL_CENTAVOS } from '@/config/plano';
import { fimDaPromocao } from '@/domain/assinatura';
import { processarReajustes } from '@/server/assinatura/reajuste';
import type { DependenciasReajustes } from '@/server/assinatura/reajuste';
import type { MensagemEmail, PortaEmail } from '@/server/integrations/email/port';
import { repoAssinaturaSistema } from '@/server/repos/assinatura';
import type { RepoAssinaturaSistema } from '@/server/repos/assinatura';

import { criarAssinaturaEm } from '../../support/assinatura';
import type { CamposTeste, EstadoAssinaturaTeste } from '../../support/assinatura';
import { APP_URL, criarSalaoD40, mp } from './apoio-iniciar';

// Apoio da D-055: assinatura promocional vinculada ao MP simulado, e-mail em memória e varredura
// restrita às assinaturas do teste (as do sistema cruzam salões).

export { mp };
export const DIA_MS = 86_400_000;
export const FIM_TESTE = new Date('2027-01-15T12:00:00Z');
/** 13ª cobrança e, com aviso no prazo, a vigência do valor novo. */
export const F = fimDaPromocao(FIM_TESTE, 12);
export const antesDe = (d: Date, dias: number) => new Date(d.getTime() - dias * DIA_MS);
export const PROMO: CamposTeste = { valorCentavos: 1999, promocaoValorCentavos: 1999, promocaoMeses: 12, testeFimEm: FIM_TESTE };
export const AVISADA: CamposTeste = {
  ...PROMO,
  reajusteValorCentavos: PRECO_MENSAL_CENTAVOS,
  reajusteEm: F,
  reajusteAvisadoEm: antesDe(F, 35),
};

/** Salão com gestor e assinatura em `estado`; no simulado, autorizada com a próxima cobrança em `proxima` (F). */
export async function promocional(estado: EstadoAssinaturaTeste, campos: CamposTeste = PROMO, proxima: Date = F) {
  const s = await criarSalaoD40();
  const { assinaturaId: simId } = await mp.criarAssinatura({
    salaoId: s.salaoId,
    emailPagador: s.s.gestor.email,
    urlRetorno: `${APP_URL}/painel/assinatura/retorno`,
    valorCentavos: 1999,
  });
  await mp.autorizar(simId, { em: antesDe(proxima, 30) });
  const assinaturaId = await criarAssinaturaEm(s.salaoId, estado, { periodoPagoAte: proxima, ...campos, provedorAssinaturaId: simId });
  return { ...s, assinaturaId, simId, email: s.s.gestor.email };
}

export function caixaDeSaida(enviar?: (m: MensagemEmail) => Promise<void>): PortaEmail & { enviados: MensagemEmail[] } {
  const enviados: MensagemEmail[] = [];
  return {
    enviados,
    async enviar(m) {
      await enviar?.(m);
      enviados.push(m);
      return { provedorId: String(enviados.length) };
    },
  };
}

export function so(...ids: string[]): RepoAssinaturaSistema {
  const r = repoAssinaturaSistema();
  return {
    ...r,
    listarParaAviso: async (a, v, c) => (await r.listarParaAviso(a, v, c, 10_000)).filter((x) => ids.includes(x.id)),
    listarParaReajuste: async (a, c) => (await r.listarParaReajuste(a, c, 10_000)).filter((x) => ids.includes(x.id)),
  };
}

export type LinhaLog = [string, Record<string, unknown>];

/** Uma execução do job só para as assinaturas `ids`. */
export async function rodar(agora: Date, ids: string[], deps: DependenciasReajustes = {}) {
  const logs: LinhaLog[] = [];
  const resumo = await processarReajustes(agora, {
    mp,
    appUrl: APP_URL,
    email: caixaDeSaida(),
    sistema: so(...ids),
    log: (e, c) => logs.push([e, c]),
    ...deps,
  });
  return { resumo, logs, codigos: logs.filter(([, c]) => 'codigo' in c).map(([e, c]) => `${e}:${String(c.codigo)}`) };
}
