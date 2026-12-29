import type { JanelaLembrete } from '@/server/repos/tipos';

import { TOLERANCIA_LEMBRETE_MS } from './config';

// Prazo do lembrete (D-056 §3.1), puro, com relógio e antecedência injetados. `inicio` é sempre o
// `reserva.inicio` derivado (primeiro item não cancelado). As duas funções são complementares: uma reserva
// dentro da janela de criação nunca está fora do prazo de envio, e vice-versa (D-1).

export type { JanelaLembrete };

/** Janela de criação: `agora + A − T < inicio <= agora + A`, e sempre `inicio > agora`. */
export function janelaDoLembrete(agora: Date, antecedenciaMs: number): JanelaLembrete {
  const t = agora.getTime();
  return {
    depoisDe: new Date(Math.max(t, t + antecedenciaMs - TOLERANCIA_LEMBRETE_MS)),
    ate: new Date(t + antecedenciaMs),
    carenciaMs: antecedenciaMs + TOLERANCIA_LEMBRETE_MS,
  };
}

/** `true` quando o atendimento já começou ou o aviso sairia 3 h ou mais depois do momento previsto. */
export function lembreteForaDoPrazo(inicio: Date, agora: Date, antecedenciaMs: number): boolean {
  const t = agora.getTime();
  return t >= inicio.getTime() || t >= inicio.getTime() - antecedenciaMs + TOLERANCIA_LEMBRETE_MS;
}
