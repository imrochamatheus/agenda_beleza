import { afterAll, describe, expect, it } from 'vitest';

import { iniciarAssinatura } from '@/server/assinatura/iniciar';
import { consultarRetorno } from '@/server/assinatura/retorno';
import { aplicarEventoAssinatura } from '@/server/assinatura/servico';
import type { PortaMercadoPago } from '@/server/integrations/mercadopago/port';
import { encerrarPrisma } from '@/server/repos/db';

import { criarSalaoComAssinatura, lerAssinatura, pagamentosDe } from '../../support/assinatura';
import { APP_URL, criarSalaoD40, mp, simDoSalao, vigenteDe } from './apoio-iniciar';

// D-055: a oferta é decidida na criação do checkout, enviada ao provedor e gravada com o vínculo.

afterAll(async () => {
  await encerrarPrisma();
});

const ANTES = new Date('2027-02-28T23:59:59.999-03:00');
const DEPOIS = new Date('2027-03-01T00:00:00.000-03:00');
const DIA_MS = 86_400_000;
const deps = { mp, appUrl: APP_URL };
const PROMO = { valorCentavos: 1999, promocaoValorCentavos: 1999, promocaoMeses: 12 };
const CHEIA = { valorCentavos: 3999, promocaoValorCentavos: null, promocaoMeses: null };

describe('contratação da oferta (D-055)', () => {
  it('CA-3: até 28/02 provedor e linha têm 1999 por 12 meses; depois, 3999 sem promoção', async () => {
    for (const [agora, esperado] of [[ANTES, PROMO], [DEPOIS, CHEIA]] as const) {
      const { salaoId, ctx } = await criarSalaoD40();
      expect((await iniciarAssinatura(ctx, agora, deps)).resultado).toBe('iniciada');
      expect((await vigenteDe(salaoId))[0]).toMatchObject(esperado);
      expect((await simDoSalao(salaoId))[0].valorCentavos).toBe(esperado.valorCentavos);
    }
  });

  it('CA-4: criada em 28/02 e autorizada em 05/03 mantém a promoção, com 30 dias a partir da autorização', async () => {
    const { salaoId, ctx } = await criarSalaoD40();
    await iniciarAssinatura(ctx, ANTES, deps);
    const em = new Date('2027-03-05T12:00:00Z');
    await mp.autorizar((await simDoSalao(salaoId))[0].id, { em });
    const logs: string[] = [];
    expect(await consultarRetorno(ctx, em, { mp, log: (e) => logs.push(e) })).toBe('teste_iniciado');
    expect((await vigenteDe(salaoId))[0]).toMatchObject({
      ...PROMO,
      estado: 'em_teste',
      testeFimEm: new Date(em.getTime() + 30 * DIA_MS),
    });
    expect(logs).toEqual([]);
  });

  it('CA-5: pendente de antes da data, continuada depois: checkout novo e linha com 3999, antigo cancelado', async () => {
    const { salaoId, ctx } = await criarSalaoD40();
    await iniciarAssinatura(ctx, ANTES, deps);
    const [linhaAntes] = await vigenteDe(salaoId);
    await iniciarAssinatura(ctx, DEPOIS, deps);
    const [antiga, nova] = await simDoSalao(salaoId);
    expect([antiga.estado, antiga.valorCentavos, nova.estado, nova.valorCentavos]).toEqual(['cancelada', 1999, 'pendente', 3999]);
    expect(await vigenteDe(salaoId)).toMatchObject([{ id: linhaAntes.id, provedorAssinaturaId: nova.id, ...CHEIA }]);
  });

  it('CA-6: assinar de novo depois de encerrada segue a oferta do momento; a antiga não muda', async () => {
    const { salaoId, ctx, assinaturaId } = await (async () => {
      const s = await criarSalaoD40();
      await iniciarAssinatura(s.ctx, ANTES, deps);
      const [a] = await vigenteDe(s.salaoId);
      await aplicarEventoAssinatura(s.ctx, { tipo: 'cancelamento' }, ANTES);
      return { ...s, assinaturaId: a.id };
    })();
    const antiga = await lerAssinatura(assinaturaId);
    expect(antiga).toMatchObject({ estado: 'encerrada', ...PROMO });
    await iniciarAssinatura(ctx, DEPOIS, deps);
    expect(await vigenteDe(salaoId)).toMatchObject([CHEIA]);
    expect(await lerAssinatura(assinaturaId)).toEqual(antiga);
  });

  it('CA-10: checkout autorizado 10 dias depois de criado: o teste acaba na primeira cobrança do provedor', async () => {
    const { salaoId, ctx } = await criarSalaoD40();
    await iniciarAssinatura(ctx, ANTES, deps);
    const agora = new Date(ANTES.getTime() + 10 * DIA_MS);
    const proximaCobrancaEm = new Date(agora.getTime() + 30 * DIA_MS);
    await mp.autorizar((await simDoSalao(salaoId))[0].id, { em: ANTES });
    // Como o adaptador real: `autorizadaEm` é a criação do checkout.
    const real: PortaMercadoPago = {
      ...mp,
      consultarAssinatura: async (id) => ({ ...(await mp.consultarAssinatura(id)), autorizadaEm: ANTES, proximaCobrancaEm }),
    };
    expect(await consultarRetorno(ctx, agora, { mp: real })).toBe('teste_iniciado');
    expect((await vigenteDe(salaoId))[0].testeFimEm).toEqual(proximaCobrancaEm);
  });

  it('CA-31: o alerta compara com o valor da linha; recusada sem valor grava o da linha', async () => {
    const s = await criarSalaoComAssinatura('ativa', { ...PROMO, periodoPagoAte: ANTES });
    const logs: string[] = [];
    const opcoes = { log: (e: string) => logs.push(e) };
    const aprovada = (n: number, valorCentavos: number) =>
      aplicarEventoAssinatura(s.ctx, { tipo: 'cobranca_aprovada', pagamentoId: `ca31-${n}-${s.salaoId}`, valorCentavos, pagoEm: ANTES }, ANTES, opcoes);
    expect((await aprovada(1, 1999)).resultado).toBe('aplicado');
    expect(logs).toEqual([]);
    expect((await aprovada(2, 3999)).resultado).toBe('aplicado');
    expect(logs).toEqual(['assinatura.valor_divergente']);
    await aplicarEventoAssinatura(s.ctx, { tipo: 'cobranca_falhou', pagamentoId: `ca31-3-${s.salaoId}`, falhouEm: ANTES }, ANTES, opcoes);
    expect((await pagamentosDe(s.assinaturaId)).map((p) => [p.status, p.valorCentavos])).toEqual([
      ['aprovado', 1999],
      ['aprovado', 3999],
      ['recusado', 1999],
    ]);
  });
});
