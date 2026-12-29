import { DIAS_AVISO_REAJUSTE, DIAS_TESTE } from '@/config/plano';

import { somarUmMesCivilUtc } from './mes-civil';

// Regras puras do fim da promoção e do reajuste (D-055 RN-7, RN-8, RN-10, RN-14). Tudo em UTC.

const DIA_MS = 86_400_000;
/** O aviso pode sair até 5 dias antes do mínimo: um atraso do job não adia o reajuste um mês. */
export const DIAS_FOLGA_AVISO = 5;
/** O valor novo é aplicado no provedor a partir de 5 dias antes da vigência. */
export const DIAS_ANTES_DE_APLICAR = 5;
/** Tolerância ao comparar datas informadas pelo provedor. */
export const DIAS_TOLERANCIA = 1;

const maisDias = (d: Date, dias: number): Date => new Date(d.getTime() + dias * DIA_MS);

/** F: `meses` somas sucessivas de um mês civil, a mesma conta das cobranças (31/01 fixa-se no dia 28). */
export function fimDaPromocao(testeFimEm: Date, meses: number): Date {
  let d = testeFimEm;
  for (let i = 0; i < meses; i++) d = somarUmMesCivilUtc(d);
  return d;
}

/** Vigência de um aviso enviado em `agora`: F ou o 1º aniversário seguinte a 30 dias ou mais; `null` = cedo demais. */
export function vigenciaDoAviso(testeFimEm: Date, meses: number, agora: Date): Date | null {
  let v = fimDaPromocao(testeFimEm, meses);
  if (agora.getTime() < maisDias(v, -(DIAS_AVISO_REAJUSTE + DIAS_FOLGA_AVISO)).getTime()) return null;
  const minima = maisDias(agora, DIAS_AVISO_REAJUSTE).getTime();
  while (v.getTime() < minima) v = somarUmMesCivilUtc(v);
  return v;
}

/** Só com a próxima cobrança em V ou depois: nenhuma cobrança promocional sai com o valor novo. */
export function cobrancaPermiteAplicar(proxima: Date | null, vigencia: Date): boolean {
  return proxima !== null && proxima.getTime() >= maisDias(vigencia, -DIAS_TOLERANCIA).getTime();
}

/**
 * Início do teste na autorização. Com a primeira cobrança informada pelo provedor, é ela menos
 * DIAS_TESTE, desde que não encurte o teste (piso) nem passe de DIAS_TESTE depois de agora (teto,
 * com 1 dia de tolerância entre relógios); senão, a autorização.
 */
export function inicioDoTeste(autorizadaEm: Date | null, proxima: Date | null, agora: Date): Date {
  const base = autorizadaEm ?? agora;
  if (proxima === null) return base;
  const t = proxima.getTime();
  const aceita = t >= maisDias(base, DIAS_TESTE).getTime() && t <= maisDias(agora, DIAS_TESTE + DIAS_TOLERANCIA).getTime();
  return aceita ? maisDias(proxima, -DIAS_TESTE) : base;
}
