import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, describe, expect, it } from 'vitest';

import { iniciarAssinatura } from '@/server/assinatura/iniciar';
import { lerTelaAssinatura } from '@/server/assinatura/tela';
import { aplicarEventoAssinatura } from '@/server/assinatura/servico';
import { criarMercadoPagoReal } from '@/server/integrations/mercadopago/real';
import type { PortaMercadoPago } from '@/server/integrations/mercadopago/port';
import { encerrarPrisma, obterPrisma } from '@/server/repos/db';

import { lerAssinatura, pagamentosDe } from '../../support/assinatura';
import { APP_URL, criarSalaoD40, simDoSalao, vigenteDe } from './apoio-iniciar';
import { AVISADA, DIA_MS, F, PROMO, antesDe, caixaDeSaida, mp, promocional, rodar } from './apoio-reajuste';
import { enviar } from './apoio-webhook';

// Lacunas da D-055 cobertas pelo tester: aviso atrasado do começo ao fim, adaptador real dentro do job,
// preço que muda depois do aviso, pagamento em paralelo com a aplicação e a tela nos dois lados de V.

afterAll(async () => {
  await encerrarPrisma();
});

const planoNaTela = async (ctx: Parameters<typeof lerTelaAssinatura>[0], agora: Date) =>
  (await lerTelaAssinatura(ctx, agora)).plano.replaceAll('\u00a0', ' ');

describe('D-055 (tester)', () => {
  it.each([
    ['job parado até 40 dias depois de F', 40, '2028-04-15T12:00:00.000Z', 15],
    ['job parado até 29 dias antes de F', -29, '2028-02-15T12:00:00.000Z', 13],
  ])('%s: nenhuma cobrança sai a 3999 antes da data avisada', async (_n, dias, vigencia, promocionais) => {
    const s = await promocional('ativa', PROMO, new Date('2027-01-15T12:00:00Z'));
    const cobradas: [string, number][] = [];
    const volta = new Date(F.getTime() + dias * DIA_MS);
    const email = caixaDeSaida();
    // Começa na 1ª cobrança; o job só volta a rodar em `volta`.
    for (let dia = new Date('2027-01-15T12:30:00Z'); cobradas.length < promocionais + 2; dia = new Date(dia.getTime() + DIA_MS)) {
      const { proximaCobrancaEm } = await mp.consultarAssinatura(s.simId);
      if (proximaCobrancaEm! <= dia) {
        const { pagamentoId, notificacao } = await mp.aprovarCobranca(s.simId, { em: proximaCobrancaEm! });
        expect((await enviar(notificacao, { agora: dia })).status).toBe(200);
        cobradas.push([proximaCobrancaEm!.toISOString(), (await mp.consultarPagamento(pagamentoId)).valorCentavos]);
      }
      if (dia >= volta) await rodar(dia, [s.assinaturaId], { email });
    }
    expect(email.enviados).toHaveLength(1);
    expect(cobradas.filter(([, v]) => v === 1999)).toHaveLength(promocionais);
    expect(cobradas.find(([, v]) => v === 3999)?.[0]).toBe(vigencia);
    expect((await pagamentosDe(s.assinaturaId)).map((p) => p.valorCentavos)).toEqual(cobradas.map(([, v]) => v));
  }, 180_000);

  it('adaptador real no job: provedor que não reflete o valor não muda a linha, não vaza nada e conclui depois', async () => {
    const s = await promocional('ativa', AVISADA);
    let noProvedor = 19.99;
    let reflete = false;
    const pedidos: string[] = [];
    const TOKEN = 'APP_USR-segredo-tester';
    const servidor = createServer((req, res) => {
      let corpo = '';
      req.on('data', (c: Buffer) => (corpo += c.toString()));
      req.on('end', () => {
        pedidos.push(`${req.method} ${corpo}`);
        if (req.method === 'PUT' && reflete) noProvedor = (JSON.parse(corpo) as { auto_recurring: { transaction_amount: number } }).auto_recurring.transaction_amount;
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({
          id: s.simId, status: 'authorized', external_reference: s.salaoId, date_created: '2026-12-16T12:00:00Z',
          next_payment_date: F.toISOString(), auto_recurring: { transaction_amount: noProvedor },
        }));
      });
    });
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
    try {
      const real = criarMercadoPagoReal(
        { accessToken: TOKEN, webhookSecret: 'x' },
        { urlBase: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}` },
      );
      const antes = await lerAssinatura(s.assinaturaId);
      const r = await rodar(antesDe(F, 5), [s.assinaturaId], { mp: real });
      expect(r.codigos).toEqual(['assinatura.reajuste_falhou:falha_provedor']);
      expect(await lerAssinatura(s.assinaturaId)).toEqual(antes);
      const texto = JSON.stringify(r.logs);
      for (const segredo of [TOKEN, s.simId, s.email]) expect(texto).not.toContain(segredo);
      reflete = true;
      expect((await rodar(antesDe(F, 4), [s.assinaturaId], { mp: real })).resumo.aplicadas).toBe(1);
      expect(pedidos.filter((p) => p.startsWith('PUT'))).toEqual(Array(2).fill('PUT {"auto_recurring":{"transaction_amount":39.99}}'));
      expect((await lerAssinatura(s.assinaturaId)).valorCentavos).toBe(3999);
    } finally {
      await new Promise<void>((ok) => servidor.close(() => ok()));
    }
  });

  it('RN-12: vale o valor avisado, mesmo diferente do preço atual', async () => {
    const s = await promocional('ativa', { ...AVISADA, reajusteValorCentavos: 2999 });
    await rodar(antesDe(F, 5), [s.assinaturaId]);
    expect((await mp.consultarAssinatura(s.simId)).valorCentavos).toBe(2999);
    expect((await lerAssinatura(s.assinaturaId)).valorCentavos).toBe(2999);
  });

  it('pagamento aprovado em paralelo com a aplicação: período e valor ficam os dois gravados', async () => {
    for (let i = 0; i < 10; i++) {
      const s = await promocional('ativa', AVISADA);
      const agora = antesDe(F, 5);
      const [, r] = await Promise.all([
        rodar(agora, [s.assinaturaId]),
        aplicarEventoAssinatura(s.ctx, { tipo: 'cobranca_aprovada', pagamentoId: `t55-${s.salaoId}`, valorCentavos: 1999, pagoEm: agora }, agora),
      ]);
      expect(r.resultado).toBe('aplicado');
      expect(await lerAssinatura(s.assinaturaId)).toMatchObject({ valorCentavos: 3999, periodoPagoAte: new Date('2028-02-15T12:00:00Z') });
    }
  });

  it('a tela diz o que será cobrado: aplicada antes de V ainda mostra o promocional; em V, só o novo', async () => {
    const s = await promocional('ativa', AVISADA);
    const aplicar = antesDe(F, 5);
    await rodar(aplicar, [s.assinaturaId]);
    expect(await planoNaTela(s.ctx, aplicar)).toBe('R$ 19,99/mês. A partir de 15/01/2028, passa a R$ 39,99/mês.');
    expect(await planoNaTela(s.ctx, F)).toBe('R$ 39,99/mês');
  });

  it('continuar × continuar na virada, com checkout anterior: linha, vínculo e valor do mesmo checkout', async () => {
    const antes = new Date('2027-03-01T02:59:59.999Z');
    const depois = new Date('2027-03-01T03:00:00.000Z');
    for (let i = 0; i < 10; i++) {
      const { salaoId, ctx } = await criarSalaoD40();
      await iniciarAssinatura(ctx, antesDe(antes, 2), { mp, appUrl: APP_URL });
      // Atrasa a criação de um dos lados: os dois já leram o mesmo checkout anterior.
      const lenta: PortaMercadoPago = { ...mp, criarAssinatura: async (e) => { await new Promise((ok) => setTimeout(ok, 15)); return mp.criarAssinatura(e); } };
      await Promise.all([
        iniciarAssinatura(ctx, antes, { mp: i % 2 ? lenta : mp, appUrl: APP_URL }),
        iniciarAssinatura(ctx, depois, { mp: i % 2 ? mp : lenta, appUrl: APP_URL }),
      ]);
      const [a] = await vigenteDe(salaoId);
      const sims = await simDoSalao(salaoId);
      expect(sims.filter((x) => x.estado === 'pendente').map((x) => [x.id, x.valorCentavos])).toEqual([[a.provedorAssinaturaId, a.valorCentavos]]);
      expect(a.promocaoMeses).toBe(a.valorCentavos === 1999 ? 12 : null);
    }
  });

  it('isolamento: o job de um salão não toca a assinatura de outro', async () => {
    const [a, b] = await Promise.all([promocional('ativa', AVISADA), promocional('ativa', AVISADA)]);
    const antesB = await obterPrisma().assinatura.findUniqueOrThrow({ where: { id: b.assinaturaId } });
    await rodar(antesDe(F, 5), [a.assinaturaId]);
    expect(await lerAssinatura(b.assinaturaId)).toEqual(antesB);
    expect((await mp.consultarAssinatura(b.simId)).valorCentavos).toBe(1999);
  });
});
