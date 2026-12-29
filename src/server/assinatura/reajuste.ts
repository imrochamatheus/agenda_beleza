import { PRECO_MENSAL_CENTAVOS } from '@/config/plano';
import { cobrancaPermiteAplicar, vigenciaDoAviso } from '@/domain/assinatura';
import { validarEnv } from '@/server/env';
import { ErroEnvioEmail } from '@/server/integrations/email/port';
import type { PortaEmail } from '@/server/integrations/email/port';
import { ErroMercadoPago } from '@/server/integrations/mercadopago/port';
import type { PortaMercadoPago } from '@/server/integrations/mercadopago/port';
import { integracoes } from '@/server/integrations/registry';
import { repos } from '@/server/repos';
import { repoAssinaturaSistema } from '@/server/repos/assinatura';
import type { CandidataAoAviso, CandidataAoReajuste, RepoAssinaturaSistema } from '@/server/repos/assinatura';
import { contextoDeSistema } from '@/server/tenant/context';

import { LOTE_REAJUSTE, MAX_LOTES_REAJUSTE } from './config';
import { montarEmailReajuste } from './reajuste-email';

// Fim da promoção (D-055 RN-9 a RN-18): avisa por e-mail e, perto da vigência, muda o valor no provedor.
// Nenhuma transação aberta: e-mail e provedor são chamados antes, e cada gravação é UM UPDATE condicional.
// Falha de um item é logada (só ids e código) e fica para o ciclo seguinte; o atraso só favorece o salão.

export type ResumoReajustes = { avisadas: number; aplicadas: number; adiadas: number; falhas: number };

export type DependenciasReajustes = {
  /** Conferido entre itens: o encerramento do worker não corta um item ao meio. */
  sinal?: AbortSignal;
  log?: (evento: string, campos: Record<string, unknown>) => void;
  mp?: PortaMercadoPago;
  email?: PortaEmail;
  appUrl?: string;
  sistema?: RepoAssinaturaSistema;
};

const ORIGEM = 'assinatura-reajuste';

const codigoDoErro = (e: unknown): string => (e instanceof ErroMercadoPago || e instanceof ErroEnvioEmail ? e.codigo : 'inesperado');

export async function processarReajustes(agora: Date, deps: DependenciasReajustes = {}): Promise<ResumoReajustes> {
  const sistema = deps.sistema ?? repoAssinaturaSistema();
  const log = deps.log ?? (() => {});
  const resumo: ResumoReajustes = { avisadas: 0, aplicadas: 0, adiadas: 0, falhas: 0 };

  async function varrer<C extends { id: string; salaoId: string }>(
    listar: (cursor: string | null) => Promise<C[]>,
    tratar: (c: C) => Promise<void>,
    eventoDeFalha: string,
  ): Promise<void> {
    let cursor: string | null = null;
    for (let lote = 0; lote < MAX_LOTES_REAJUSTE; lote++) {
      if (deps.sinal?.aborted) return;
      const candidatas = await listar(cursor);
      for (const c of candidatas) {
        if (deps.sinal?.aborted) return;
        try {
          await tratar(c);
        } catch (e) {
          resumo.falhas++;
          log(eventoDeFalha, { assinaturaId: c.id, salaoId: c.salaoId, codigo: codigoDoErro(e) });
        }
      }
      if (candidatas.length < LOTE_REAJUSTE) return;
      cursor = candidatas[candidatas.length - 1].id;
    }
  }

  async function avisar(c: CandidataAoAviso): Promise<void> {
    const vigencia = vigenciaDoAviso(c.testeFimEm, c.meses, agora);
    if (vigencia === null) return;
    const ids = { assinaturaId: c.id, salaoId: c.salaoId };
    if (c.emailGestor === null) {
      resumo.falhas++;
      log('assinatura.aviso_falhou', { ...ids, codigo: 'sem_email' });
      return;
    }
    const mensagem = montarEmailReajuste({
      para: c.emailGestor,
      nomeSalao: c.nomeSalao,
      valorAtual: c.valorCentavos,
      valorNovo: PRECO_MENSAL_CENTAVOS,
      vigencia,
      fuso: c.fuso,
      appUrl: deps.appUrl ?? validarEnv(process.env).APP_URL,
    });
    await (deps.email ?? integracoes().email).enviar(mensagem);
    // Só depois do envio aceito: uma queda aqui repete o e-mail, nunca grava um aviso que não saiu.
    const gravou = await repos().assinaturas.gravarAviso(contextoDeSistema(c.salaoId, ORIGEM), {
      id: c.id,
      valorAtual: c.valorCentavos,
      valorNovo: PRECO_MENSAL_CENTAVOS,
      vigencia,
      agora,
    });
    if (gravou) {
      resumo.avisadas++;
      log('assinatura.aviso_enviado', ids);
    } else {
      resumo.falhas++;
      log('assinatura.aviso_falhou', { ...ids, codigo: 'linha_mudou' });
    }
  }

  async function aplicar(c: CandidataAoReajuste): Promise<void> {
    const ids = { assinaturaId: c.id, salaoId: c.salaoId };
    const adiar = (codigo: string) => {
      resumo.adiadas++;
      log('assinatura.reajuste_adiado', { ...ids, codigo });
    };
    const mp = deps.mp ?? integracoes().mercadoPago;
    const noProvedor = await mp.consultarAssinatura(c.provedorId);
    if (noProvedor.salaoId !== c.salaoId) return adiar('salao_divergente');
    if (noProvedor.estado !== 'autorizada') return adiar('nao_autorizada');
    // Já com o valor novo: um ciclo anterior alterou e caiu antes de gravar.
    if (noProvedor.valorCentavos !== c.reajusteValorCentavos) {
      if (!cobrancaPermiteAplicar(noProvedor.proximaCobrancaEm, c.vigencia)) return adiar('cobranca_antes_da_vigencia');
      await mp.alterarValor(c.provedorId, c.reajusteValorCentavos);
    }
    const gravou = await repos().assinaturas.gravarReajusteAplicado(contextoDeSistema(c.salaoId, ORIGEM), {
      id: c.id,
      provedorId: c.provedorId,
      valorAnterior: c.valorCentavos,
      agora,
    });
    if (!gravou) return adiar('linha_mudou');
    resumo.aplicadas++;
    log('assinatura.reajuste_aplicado', ids);
  }

  await varrer((cursor) => sistema.listarParaAviso(agora, PRECO_MENSAL_CENTAVOS, cursor, LOTE_REAJUSTE), avisar, 'assinatura.aviso_falhou');
  await varrer((cursor) => sistema.listarParaReajuste(agora, cursor, LOTE_REAJUSTE), aplicar, 'assinatura.reajuste_falhou');
  log('assinatura.reajustes', resumo);
  return resumo;
}
