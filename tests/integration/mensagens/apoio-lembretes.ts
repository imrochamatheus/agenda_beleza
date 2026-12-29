import { VERSAO_TERMOS } from '@/config/termos';
import { criarEmailSimulado } from '@/server/integrations/email/simulado';
import { criarWhatsAppSimulado } from '@/server/integrations/whatsapp/simulado';
import { enviarMensagem } from '@/server/mensagens/envio';
import type { DependenciasEnvio } from '@/server/mensagens/envio';
import { obterPrisma } from '@/server/repos/db';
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
export const emailSimulado = criarEmailSimulado();

/** Uma execução do envio, sem pg-boss, com o relógio dado. */
export const enviarEm = (mensagemId: string, agora: Date, atual = 1, maxima = 5, antecedenciaMs = A, deps: Partial<DependenciasEnvio> = {}) =>
  enviarMensagem(mensagemId, { atual, maxima }, {
    whatsapp: () => simulado,
    email: () => emailSimulado,
    appUrl: () => 'https://app.exemplo.test',
    agora: () => agora,
    antecedenciaLembreteMs: () => antecedenciaMs,
    log: () => {},
    ...deps,
  });

/**
 * Grava `n` lembretes por WhatsApp já enviados do salão, com `criado_em` dado: enche o limite do mês
 * (D-056 C-4) sem passar pelo envio. Ficam na reserva do cenário, em revisões altas.
 */
export async function lembretesJaEnviados(
  s: { salaoId: string; reservaId: string },
  n: number,
  criadoEm: Date,
  o: { tipo?: string; canal?: string; estado?: string; erroCodigo?: string | null } = {},
): Promise<void> {
  await obterPrisma().$executeRaw`
    INSERT INTO mensagem (salao_id, reserva_id, tipo, canal, revisao, estado, erro_codigo, criado_em, atualizado_em)
    SELECT ${s.salaoId}::uuid, ${s.reservaId}::uuid, ${o.tipo ?? 'lembrete'}::tipo_mensagem, ${o.canal ?? 'whatsapp'}::canal_mensagem,
           base.de + g, ${o.estado ?? 'enviada'}::estado_mensagem, ${o.erroCodigo ?? null}, ${criadoEm}, ${criadoEm}
      FROM (SELECT COALESCE(max(revisao), 0) + 1000 AS de FROM mensagem WHERE reserva_id = ${s.reservaId}::uuid) base,
           generate_series(1, ${n}::int) g`;
}
