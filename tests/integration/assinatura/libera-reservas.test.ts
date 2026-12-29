import { afterAll, describe, expect, it, vi } from 'vitest';

import { iniciarAssinatura } from '@/server/assinatura/iniciar';
import { consultarRetorno } from '@/server/assinatura/retorno';
import { encerrarPrisma } from '@/server/repos/db';
import { reservarPelaPagina } from '@/server/reserva-publica/servico';

import { enfileirar, entradaPublica } from '../../support/reserva-publica';
import { AGORA, contarLinhas, criarCenarioReserva } from '../../support/reservas';

import { APP_URL, mp, simDoSalao, vigenteDe } from './apoio-iniciar';

// D-059 CA-7 (RN-5): o que libera as reservas é a autorização confirmada pelo provedor, não o clique em
// "Assinar". Serviços reais do começo ao fim, com o Mercado Pago simulado; nenhum estado é gravado à mão.

afterAll(async () => {
  vi.restoreAllMocks();
  await encerrarPrisma();
});

describe('a assinatura ativada libera as reservas', () => {
  it('sem assinatura recusa → pendente recusa → autorizada no provedor → a reserva pública seguinte é aceita', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const c = await criarCenarioReserva({ assinatura: null });
    const salaoId = c.s.salaoId;
    const reservar = () => reservarPelaPagina(entradaPublica(c), AGORA, { enfileirar });
    const vazio = await contarLinhas(salaoId);
    expect(await vigenteDe(salaoId)).toEqual([]);
    expect(await reservar()).toEqual({ resultado: 'indisponivel' });

    expect((await iniciarAssinatura(c.ctxEquipe, AGORA, { mp, appUrl: APP_URL })).resultado).toBe('iniciada');
    expect((await vigenteDe(salaoId)).map((a) => a.estado)).toEqual(['pendente']);
    expect(await reservar()).toEqual({ resultado: 'indisponivel' });
    // Voltar do checkout sem autorizar não libera.
    expect(await consultarRetorno(c.ctxEquipe, AGORA, { mp })).toBe('aguardando');
    expect(await reservar()).toEqual({ resultado: 'indisponivel' });
    expect(await contarLinhas(salaoId)).toEqual(vazio);

    const [sim] = await simDoSalao(salaoId);
    await mp.autorizar(sim.id, { em: AGORA });
    expect(await consultarRetorno(c.ctxEquipe, AGORA, { mp })).toBe('teste_iniciado');
    expect((await vigenteDe(salaoId)).map((a) => a.estado)).toEqual(['em_teste']);
    expect((await reservar()).resultado).toBe('confirmada');
    expect(await contarLinhas(salaoId)).toEqual({
      reserva: vazio.reserva + 1,
      itens: vazio.itens + 1,
      cliente: vazio.cliente + 1,
      consentimento: vazio.consentimento + 1,
      mensagem: vazio.mensagem + 1,
    });
  });
});
