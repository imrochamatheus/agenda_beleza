import { afterEach, describe, expect, it } from 'vitest';

import { criarEmailSimulado } from '@/server/integrations/email/simulado';
import { criarWhatsAppSimulado } from '@/server/integrations/whatsapp/simulado';
import { criarWhatsappReserva } from '@/worker/handlers/whatsapp-reserva';
import type { ContextoJob } from '@/worker/handlers/tipos';

import { chamadasDaChave, criarCenarioMensagem, criarMensagem, emailsPara, lerMensagem, lerTentativas, mensagensDaReservaDireto } from '../../support/mensagens';

import { APP_URL_DE_TESTE, limparFalhasForcadas, registrar } from './apoio';

// D-024 T-7: CA-4 (registro paralelo, sem 23505) e CA-9 (dois executores do mesmo job). Estabilidade ×10
// no comando documentado.

afterEach(limparFalhasForcadas);

const ctxJob = (): ContextoJob => ({ id: 'j', fila: 'whatsapp-reserva', tentativa: 1, tentativasMaximas: 5, agendadoPara: new Date(), sinal: new AbortController().signal, log: () => {} });

const handler = () =>
  criarWhatsappReserva({
    whatsapp: () => criarWhatsAppSimulado(),
    email: () => criarEmailSimulado(),
    appUrl: () => APP_URL_DE_TESTE,
  });

// D-056 CB-14: as duas garantias valem nos dois canais.
const CANAIS = [['lembrete', 'whatsapp', 0], ['remarcacao', 'email', 1]] as const;
/** Quantas vezes a mensagem saiu de fato, no canal dela. */
const envios = async (s: { reservaId: string; email: string | null }, tipo: string, revisao: number) => ({
  whatsapp: (await chamadasDaChave(`${s.reservaId}:${tipo}:${revisao}`)).length,
  email: (await emailsPara(s.email)).length,
});

describe('CA-4: registro do mesmo evento em transações concorrentes', () => {
  it.each(CANAIS)('%s (%s): 10 registros em paralelo → 1 linha, 1 criada, nenhum erro (nada de 23505)', async (tipo, canal, revisao) => {
    const s = await criarCenarioMensagem({ revisao });
    const rs = await Promise.allSettled(Array.from({ length: 10 }, () => registrar(s, tipo)));
    expect(rs.filter((r) => r.status === 'rejected')).toEqual([]);
    const ok = rs.map((r) => (r as PromiseFulfilledResult<Awaited<ReturnType<typeof registrar>>>).value);
    expect(ok.filter((r) => r.criada)).toHaveLength(1);
    expect(new Set(ok.map((r) => r.mensagemId)).size).toBe(1);
    expect(ok.filter((r) => r.precisaEnfileirar)).toHaveLength(1);
    const linhas = await mensagensDaReservaDireto(s.reservaId);
    expect(linhas.map((m) => [m.canal, m.revisao])).toEqual([[canal, revisao]]);
  });
});

describe('CA-9: o mesmo job executado por dois executores simultâneos', () => {
  it.each(CANAIS)('%s (%s): uma chamada ao adaptador, uma tentativa e estado enviada (sem usar o pg-boss para deduplicar)', async (tipo, canal, revisao) => {
    const s = await criarCenarioMensagem({ revisao });
    const id = await criarMensagem({ salaoId: s.salaoId, reservaId: s.reservaId, tipo, revisao });
    const h = handler();
    const resultados = await Promise.allSettled(Array.from({ length: 6 }, () => h.processar({ mensagemId: id }, ctxJob())));
    expect(resultados.filter((r) => r.status === 'rejected')).toEqual([]);
    expect(await envios(s, tipo, revisao)).toEqual({ whatsapp: 0, email: 0, [canal]: 1 });
    const t = await lerTentativas(id);
    expect(t).toHaveLength(1);
    expect(t[0].resultado).toBe('sucesso');
    expect((await lerMensagem(id)).estado).toBe('enviada');
  });

  it.each(CANAIS)('%s (%s): job repetido depois de enviada não envia de novo (RN-10)', async (tipo, canal, revisao) => {
    const s = await criarCenarioMensagem({ revisao });
    const id = await criarMensagem({ salaoId: s.salaoId, reservaId: s.reservaId, tipo, revisao });
    const h = handler();
    await h.processar({ mensagemId: id }, ctxJob());
    await h.processar({ mensagemId: id }, ctxJob());
    expect(await envios(s, tipo, revisao)).toEqual({ whatsapp: 0, email: 0, [canal]: 1 });
    expect(await lerTentativas(id)).toHaveLength(1);
  });
});
