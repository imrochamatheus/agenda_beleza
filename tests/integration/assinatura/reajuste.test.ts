import { afterAll, describe, expect, it } from 'vitest';

import { processarReajustes } from '@/server/assinatura/reajuste';
import { aplicarEventoAssinatura } from '@/server/assinatura/servico';
import { ErroEnvioEmail } from '@/server/integrations/email/port';
import type { PortaMercadoPago } from '@/server/integrations/mercadopago/port';
import { encerrarPrisma, obterPrisma } from '@/server/repos/db';

import { criarAssinaturaEm, criarSalaoComAssinatura, lerAssinatura } from '../../support/assinatura';
import type { EstadoAssinaturaTeste } from '../../support/assinatura';
import { espiar } from './apoio-cancelar';
import { criarSalaoD40 } from './apoio-iniciar';
import { AVISADA, DIA_MS, F, FIM_TESTE, PROMO, antesDe, caixaDeSaida, mp, promocional, rodar } from './apoio-reajuste';

// D-055: aviso (CA-12 a CA-16) e aplicação (CA-17, CA-19 a CA-23, CA-25) do valor que vale depois da promoção.

afterAll(async () => {
  await encerrarPrisma();
});

const AVISAR = antesDe(F, 35);
const APLICAR = antesDe(F, 5);

describe('aviso do novo valor', () => {
  it('CA-12: nada 36 dias antes de F; 35 dias antes, um e-mail com os valores e V = F; repetir não envia outro', async () => {
    const s = await promocional('ativa');
    const email = caixaDeSaida();
    const antes = await lerAssinatura(s.assinaturaId);
    await rodar(antesDe(F, 36), [s.assinaturaId], { email });
    await rodar(new Date(AVISAR.getTime() - 1), [s.assinaturaId], { email });
    expect(email.enviados).toEqual([]);

    const { resumo, logs } = await rodar(AVISAR, [s.assinaturaId], { email });
    expect(resumo).toEqual({ avisadas: 1, aplicadas: 0, adiadas: 0, falhas: 0 });
    expect(email.enviados.map((m) => m.para)).toEqual([s.email]);
    const texto = email.enviados[0].texto.replace(/\u00a0/g, ' ');
    for (const parte of ['R$ 19,99', 'R$ 39,99', '15/01/2028', '/painel/assinatura']) expect(texto).toContain(parte);
    // Estado, valor e datas não mudam (RN-18).
    expect(await lerAssinatura(s.assinaturaId)).toEqual({
      ...antes, reajusteValorCentavos: 3999, reajusteEm: F, reajusteAvisadoEm: AVISAR, atualizadoEm: AVISAR,
    });
    expect(logs).toEqual([
      ['assinatura.aviso_enviado', { assinaturaId: s.assinaturaId, salaoId: s.salaoId }],
      ['assinatura.reajustes', resumo],
    ]);

    expect((await rodar(new Date(AVISAR.getTime() + DIA_MS), [s.assinaturaId], { email })).resumo.avisadas).toBe(0);
    expect(email.enviados).toHaveLength(1);
  });

  it('CA-13: aviso atrasado leva a vigência ao primeiro aniversário a pelo menos 30 dias', async () => {
    for (const [agora, vigencia] of [
      [antesDe(F, 29), '2028-02-15T12:00:00.000Z'],
      [antesDe(F, -40), '2028-04-15T12:00:00.000Z'],
    ] as const) {
      const s = await promocional('ativa');
      await rodar(agora, [s.assinaturaId]);
      expect((await lerAssinatura(s.assinaturaId)).reajusteEm?.toISOString()).toBe(vigencia);
    }
  });

  it('CA-14: falha no envio não grava nada, não vaza a mensagem do erro, e o ciclo seguinte conclui', async () => {
    const s = await promocional('em_carencia');
    const antes = await lerAssinatura(s.assinaturaId);
    const quebrada = caixaDeSaida(async () => {
      throw new ErroEnvioEmail('conexao', true);
    });
    const r = await rodar(AVISAR, [s.assinaturaId], { email: quebrada });
    expect(r.codigos).toEqual(['assinatura.aviso_falhou:conexao']);
    expect(await lerAssinatura(s.assinaturaId)).toEqual(antes);
    const outra = await rodar(AVISAR, [s.assinaturaId], { email: caixaDeSaida(async () => Promise.reject(new Error(`segredo ${s.email}`))) });
    expect(outra.codigos).toEqual(['assinatura.aviso_falhou:inesperado']);
    expect(JSON.stringify(outra.logs)).not.toContain('segredo');
    expect((await rodar(AVISAR, [s.assinaturaId])).resumo.avisadas).toBe(1);
    expect((await lerAssinatura(s.assinaturaId)).reajusteEm).toEqual(F);
  });

  it('CA-15: outros estados e sem promoção não recebem; a suspensa que volta a ativa recebe no ciclo seguinte', async () => {
    const estados: EstadoAssinaturaTeste[] = ['pendente', 'em_teste', 'suspensa', 'cancelada', 'encerrada'];
    const fora = await Promise.all(estados.map((e) => promocional(e)));
    const semPromocao = await promocional('ativa', { testeFimEm: FIM_TESTE, valorCentavos: 1999 });
    const ids = [...fora, semPromocao].map((x) => x.assinaturaId);
    const email = caixaDeSaida();
    await rodar(AVISAR, ids, { email });
    expect(email.enviados).toEqual([]);
    const suspensa = fora[2];
    await aplicarEventoAssinatura(
      suspensa.ctx,
      { tipo: 'cobranca_aprovada', pagamentoId: `ca15-${suspensa.salaoId}`, valorCentavos: 1999, pagoEm: AVISAR },
      AVISAR,
    );
    await rodar(AVISAR, ids, { email });
    expect(email.enviados.map((m) => m.para)).toEqual([suspensa.email]);
  });

  it('CA-16: teste estendido pelo admin leva o fim da promoção junto', async () => {
    const s = await promocional('ativa', { ...PROMO, testeFimEm: new Date(FIM_TESTE.getTime() + 10 * DIA_MS) });
    const novoF = new Date('2028-01-25T12:00:00Z');
    expect((await rodar(AVISAR, [s.assinaturaId])).resumo.avisadas).toBe(0);
    expect((await rodar(antesDe(novoF, 35), [s.assinaturaId])).resumo.avisadas).toBe(1);
    expect((await lerAssinatura(s.assinaturaId)).reajusteEm).toEqual(novoF);
  });

  it('sem e-mail do gestor: registra e pula', async () => {
    const s = await criarSalaoComAssinatura('ativa', PROMO);
    const r = await rodar(AVISAR, [s.assinaturaId]);
    expect([r.resumo.falhas, r.codigos]).toEqual([1, ['assinatura.aviso_falhou:sem_email']]);
  });

  it('cancelada entre o envio e a gravação: nada é gravado', async () => {
    const s = await promocional('ativa');
    const email = caixaDeSaida(async () => {
      await aplicarEventoAssinatura(s.ctx, { tipo: 'cancelamento' }, AVISAR);
    });
    expect((await rodar(AVISAR, [s.assinaturaId], { email })).codigos).toEqual(['assinatura.aviso_falhou:linha_mudou']);
    expect(await lerAssinatura(s.assinaturaId)).toMatchObject({ estado: 'cancelada', reajusteEm: null });
  });
});

describe('aplicação no provedor', () => {
  it('CA-17: nada 6 dias antes de V; 5 dias antes, muda no provedor e na linha, mesmo com aviso de menos de 30 dias', async () => {
    const s = await promocional('ativa', { ...AVISADA, reajusteAvisadoEm: antesDe(F, 30) });
    const porta = espiar();
    await rodar(antesDe(F, 6), [s.assinaturaId], { mp: porta });
    expect(porta.chamadas).toEqual([]);
    const antes = await lerAssinatura(s.assinaturaId);
    const { resumo } = await rodar(APLICAR, [s.assinaturaId], { mp: porta });
    expect(resumo).toEqual({ avisadas: 0, aplicadas: 1, adiadas: 0, falhas: 0 });
    expect(porta.chamadas).toEqual(['consultarAssinatura', 'alterarValor']);
    expect((await mp.consultarAssinatura(s.simId)).valorCentavos).toBe(3999);
    expect(await lerAssinatura(s.assinaturaId)).toEqual({ ...antes, valorCentavos: 3999, atualizadoEm: APLICAR });
    await rodar(F, [s.assinaturaId], { mp: porta });
    expect(porta.chamadas).toHaveLength(2);
  });

  it('CA-19: próxima cobrança antes de V (além de 1 dia) ou ausente: não altera; dentro da tolerância, altera', async () => {
    const cedo = await promocional('ativa', AVISADA, new Date(antesDe(F, 1).getTime() - 1));
    const noLimite = await promocional('ativa', AVISADA, antesDe(F, 1));
    const semData = await promocional('ativa', AVISADA);
    const porta: PortaMercadoPago = {
      ...mp,
      consultarAssinatura: async (id) => ({ ...(await mp.consultarAssinatura(id)), ...(id === semData.simId ? { proximaCobrancaEm: null } : {}) }),
    };
    const r = await rodar(APLICAR, [cedo, noLimite, semData].map((x) => x.assinaturaId), { mp: porta });
    expect(r.resumo).toMatchObject({ aplicadas: 1, adiadas: 2, falhas: 0 });
    expect(new Set(r.codigos)).toEqual(new Set(['assinatura.reajuste_adiado:cobranca_antes_da_vigencia']));
    const valores = await Promise.all([cedo, noLimite, semData].map(async (x) => (await mp.consultarAssinatura(x.simId)).valorCentavos));
    expect(valores).toEqual([1999, 3999, 1999]);
    expect((await lerAssinatura(cedo.assinaturaId)).valorCentavos).toBe(1999);
  });

  it('assinatura cancelada no provedor ou de outro salão: não altera', async () => {
    const cancelada = await promocional('ativa', AVISADA);
    await mp.cancelarAssinatura(cancelada.simId);
    const trocada = await promocional('ativa', AVISADA);
    const porta: PortaMercadoPago = {
      ...espiar(),
      consultarAssinatura: async (id) => ({ ...(await mp.consultarAssinatura(id)), ...(id === trocada.simId ? { salaoId: cancelada.salaoId } : {}) }),
      alterarValor: async () => Promise.reject(new Error('não deveria alterar')),
    };
    const r = await rodar(APLICAR, [cancelada.assinaturaId, trocada.assinaturaId], { mp: porta });
    expect(r.codigos.sort()).toEqual(['assinatura.reajuste_adiado:nao_autorizada', 'assinatura.reajuste_adiado:salao_divergente']);
    expect((await lerAssinatura(trocada.assinaturaId)).valorCentavos).toBe(1999);
  });

  it('CA-20/CA-21: erro na alteração não muda a linha; queda depois de alterar, o ciclo seguinte só grava', async () => {
    const s = await promocional('ativa', AVISADA);
    const antes = await lerAssinatura(s.assinaturaId);
    await mp.forcarErro('alterarValor');
    expect((await rodar(APLICAR, [s.assinaturaId])).codigos).toEqual(['assinatura.reajuste_falhou:falha_provedor']);
    expect(await lerAssinatura(s.assinaturaId)).toEqual(antes);
    expect((await mp.consultarAssinatura(s.simId)).valorCentavos).toBe(1999);

    const cai: PortaMercadoPago = {
      ...mp,
      alterarValor: async (id, v) => {
        await mp.alterarValor(id, v);
        throw new Error('queda');
      },
    };
    expect((await rodar(APLICAR, [s.assinaturaId], { mp: cai })).codigos).toEqual(['assinatura.reajuste_falhou:inesperado']);
    expect(await lerAssinatura(s.assinaturaId)).toEqual(antes);

    const porta = espiar();
    expect((await rodar(APLICAR, [s.assinaturaId], { mp: porta })).resumo.aplicadas).toBe(1);
    expect(porta.chamadas).toEqual(['consultarAssinatura']);
    expect((await lerAssinatura(s.assinaturaId)).valorCentavos).toBe(3999);
  });

  it('CA-22: avisada e cancelada antes de V: o provedor nem é chamado', async () => {
    const s = await promocional('ativa', AVISADA);
    await aplicarEventoAssinatura(s.ctx, { tipo: 'cancelamento' }, antesDe(F, 10));
    const porta = espiar();
    await rodar(APLICAR, [s.assinaturaId], { mp: porta });
    expect(porta.chamadas).toEqual([]);
    expect(await lerAssinatura(s.assinaturaId)).toMatchObject({ estado: 'cancelada', valorCentavos: 1999 });
  });

  it('CA-23: suspensa durante a janela e ativa depois de V: aplica no ciclo seguinte, sem novo aviso', async () => {
    const depois = antesDe(F, -20);
    const s = await promocional('suspensa', AVISADA, antesDe(F, -31));
    const email = caixaDeSaida();
    await rodar(F, [s.assinaturaId], { email });
    expect((await lerAssinatura(s.assinaturaId)).valorCentavos).toBe(1999);
    await aplicarEventoAssinatura(s.ctx, { tipo: 'cobranca_aprovada', pagamentoId: `ca23-${s.salaoId}`, valorCentavos: 1999, pagoEm: depois }, depois);
    await rodar(depois, [s.assinaturaId], { email });
    expect((await lerAssinatura(s.assinaturaId)).valorCentavos).toBe(3999);
    expect(email.enviados).toEqual([]);
  });
});

describe('execução do lote', () => {
  it('CA-25: uma assinatura com falha não impede as demais, no aviso e na aplicação', async () => {
    const [a, b, c, d] = await Promise.all([promocional('ativa'), promocional('ativa'), promocional('ativa', AVISADA), promocional('ativa', AVISADA)]);
    const email = caixaDeSaida(async (m) => {
      if (m.para === a.email) throw new ErroEnvioEmail('recusado', false);
    });
    const porta: PortaMercadoPago = { ...mp, consultarAssinatura: (id) => (id === c.simId ? Promise.reject(new Error('x')) : mp.consultarAssinatura(id)) };
    const { resumo } = await rodar(APLICAR, [a, b, c, d].map((x) => x.assinaturaId), { email, mp: porta });
    expect(resumo).toEqual({ avisadas: 1, aplicadas: 1, adiadas: 0, falhas: 2 });
    expect((await lerAssinatura(b.assinaturaId)).reajusteEm).not.toBeNull();
    expect((await lerAssinatura(d.assinaturaId)).valorCentavos).toBe(3999);
  });

  it('sinal abortado: termina o item em andamento e não começa outro', async () => {
    const [a, b] = await Promise.all([promocional('ativa'), promocional('ativa')]);
    const parar = new AbortController();
    const email = caixaDeSaida(async () => parar.abort());
    const { resumo } = await rodar(AVISAR, [a.assinaturaId, b.assinaturaId], { email, sinal: parar.signal });
    expect([resumo.avisadas, email.enviados.length]).toEqual([1, 1]);
  });

  it('mais de um lote: todas são avisadas, com as dependências padrão (e-mail simulado e APP_URL do ambiente)', async () => {
    const emails: string[] = [];
    for (let i = 0; i < 101; i++) {
      const s = await criarSalaoD40();
      await criarAssinaturaEm(s.salaoId, 'ativa', PROMO);
      emails.push(s.s.gestor.email);
    }
    const s = await promocional('ativa', AVISADA);
    await processarReajustes(APLICAR);
    const enviados = await obterPrisma().emailLog.findMany({ where: { destinatario: { in: emails } }, select: { destinatario: true } });
    expect(enviados.map((e) => e.destinatario).sort()).toEqual([...emails].sort());
    expect((await lerAssinatura(s.assinaturaId)).valorCentavos).toBe(3999);
  }, 120_000);
});
