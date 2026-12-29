import { afterAll, describe, expect, it } from 'vitest';

import { iniciarAssinatura } from '@/server/assinatura/iniciar';
import { consultarRetorno } from '@/server/assinatura/retorno';
import { encerrarPrisma } from '@/server/repos/db';

import { lerAssinatura, pagamentosDe } from '../../support/assinatura';
import { APP_URL, criarSalaoD40, mp, vigenteDe } from './apoio-iniciar';
import { DIA_MS, antesDe, caixaDeSaida, rodar } from './apoio-reajuste';
import { enviar } from './apoio-webhook';

// D-055 CA-18: do checkout ao 14º mês, com um job por dia e as cobranças chegando pelo webhook.

afterAll(async () => {
  await encerrarPrisma();
});

describe('ciclo completo da promoção', () => {
  it.each([
    ['2027-01-15T12:00:00Z', '2028-01-15T12:00:00.000Z'],
    ['2027-01-31T12:00:00Z', '2028-01-28T12:00:00.000Z'],
  ])('CA-18: teste até %s: 12 cobranças de 1999 e a 13ª de 3999', async (fimDoTeste, decimaTerceira) => {
    const fim = new Date(fimDoTeste);
    const inicio = antesDe(fim, 30);
    const { salaoId, ctx } = await criarSalaoD40();
    await iniciarAssinatura(ctx, inicio, { mp, appUrl: APP_URL });
    const [{ id, provedorAssinaturaId }] = await vigenteDe(salaoId);
    const simId = provedorAssinaturaId!;
    await mp.autorizar(simId, { em: inicio });
    expect(await consultarRetorno(ctx, inicio, { mp })).toBe('teste_iniciado');

    const email = caixaDeSaida();
    const cobradas: [string, number][] = [];
    let avisadoEm: Date | null = null;
    // O job roda ao meio-dia e meia, depois da cobrança do dia: a cada dia, cobrança e varredura.
    for (let dia = new Date(inicio.getTime() + 30 * 60_000); cobradas.length < 14; dia = new Date(dia.getTime() + DIA_MS)) {
      const { proximaCobrancaEm } = await mp.consultarAssinatura(simId);
      if (proximaCobrancaEm! <= dia) {
        const { pagamentoId, notificacao } = await mp.aprovarCobranca(simId, { em: proximaCobrancaEm! });
        expect((await enviar(notificacao, { agora: dia })).status).toBe(200);
        cobradas.push([proximaCobrancaEm!.toISOString(), (await mp.consultarPagamento(pagamentoId)).valorCentavos]);
      }
      const { resumo } = await rodar(dia, [id], { email });
      expect(resumo.falhas).toBe(0);
      if (resumo.avisadas > 0) avisadoEm = dia;
    }

    expect(cobradas.map(([, v]) => v)).toEqual([...Array<number>(12).fill(1999), 3999, 3999]);
    expect(cobradas[0][0]).toBe(fim.toISOString());
    expect(cobradas[12][0]).toBe(decimaTerceira);
    expect((await pagamentosDe(id)).map((p) => p.valorCentavos)).toEqual(cobradas.map(([, v]) => v));
    expect(email.enviados).toHaveLength(1);
    expect((Date.parse(decimaTerceira) - avisadoEm!.getTime()) / DIA_MS).toBeGreaterThanOrEqual(30);
    expect(await lerAssinatura(id)).toMatchObject({
      estado: 'ativa', valorCentavos: 3999, promocaoValorCentavos: 1999, reajusteValorCentavos: 3999, reajusteEm: new Date(decimaTerceira),
    });
  }, 180_000);
});
