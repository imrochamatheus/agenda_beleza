import { VERSAO_TERMOS } from '@/config/termos';
import { criarWhatsAppSimulado } from '@/server/integrations/whatsapp/simulado';
import { enviarMensagem } from '@/server/mensagens/envio';
import { varrerLembretes } from '@/server/mensagens/lembretes';
import type { DependenciasLembretes } from '@/server/mensagens/lembretes';

import { criarCenarioMensagem, mensagensDaReservaDireto } from '../../support/mensagens';
import type { OpcoesCenario } from '../../support/mensagens';

// Apoio dos testes do lembrete (D-056). A varredura é de sistema (todos os salões da base do arquivo):
// cada caso usa um dia próprio e confere só as próprias reservas. Relógio sempre injetado.

export const H = 3_600_000;
export const DIA_MS = 24 * H;
export const A = 24 * H;
export const antes = (inicio: Date, ms: number) => new Date(inicio.getTime() - ms);

let dia = Date.UTC(2031, 0, 1, 13);
/** 13:00Z (10:00 em São Paulo) de um dia ainda não usado neste arquivo, com 7 dias de folga. */
export function inicioNovo(): Date {
  dia += 7 * DIA_MS;
  return new Date(dia);
}

/** Reserva marcada 30 dias antes, com aceite da versão vigente dos termos. */
export function cenarioParaLembrar(o: OpcoesCenario & { inicio: Date }) {
  return criarCenarioMensagem({ versaoTermos: VERSAO_TERMOS, itensAtualizadosEm: antes(o.inicio, 30 * DIA_MS), ...o });
}

const semFila = async () => ({ criado: true as const, id: 'job' });

export const varrer = (agora: Date, o: Partial<DependenciasLembretes> = {}) =>
  varrerLembretes(agora, { antecedenciaMs: A, enfileirar: semFila, ...o });

/** Só as mensagens `lembrete` da reserva, por revisão. */
export async function lembretesDe(reservaId: string) {
  return (await mensagensDaReservaDireto(reservaId)).filter((m) => m.tipo === 'lembrete').sort((a, b) => a.revisao - b.revisao);
}

export const simulado = criarWhatsAppSimulado();

/** Uma execução do envio, sem pg-boss, com o relógio dado. */
export const enviarEm = (mensagemId: string, agora: Date, atual = 1, maxima = 5, antecedenciaMs = A) =>
  enviarMensagem(mensagemId, { atual, maxima }, {
    whatsapp: () => simulado,
    agora: () => agora,
    antecedenciaLembreteMs: () => antecedenciaMs,
    log: () => {},
  });
