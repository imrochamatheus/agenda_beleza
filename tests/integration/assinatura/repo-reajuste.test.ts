import { randomUUID } from 'node:crypto';

import { afterAll, describe, expect, it } from 'vitest';

import { repos } from '@/server/repos';
import { repoAssinaturaSistema } from '@/server/repos/assinatura';
import { encerrarPrisma } from '@/server/repos/db';
import { contextoDeSistema } from '@/server/tenant/context';

import { criarAssinaturaEm, criarSalaoComAssinatura, lerAssinatura } from '../../support/assinatura';
import type { CamposTeste, EstadoAssinaturaTeste } from '../../support/assinatura';
import { criarSalaoD40 } from './apoio-iniciar';

// D-055: gravações condicionais e varreduras do reajuste. As varreduras cruzam salões: os testes filtram pelos próprios ids.

afterAll(async () => {
  await encerrarPrisma();
});

const DIA_MS = 86_400_000;
const FIM_TESTE = new Date('2027-01-15T12:00:00Z');
const F = new Date('2028-01-15T12:00:00Z');
const AGORA = new Date(F.getTime() - 35 * DIA_MS);
const PROMO: CamposTeste = { valorCentavos: 1999, promocaoValorCentavos: 1999, promocaoMeses: 12, testeFimEm: FIM_TESTE };
const AVISADA: CamposTeste = { ...PROMO, reajusteValorCentavos: 3999, reajusteEm: F, reajusteAvisadoEm: AGORA };
const ESTADOS_SEM_REAJUSTE: EstadoAssinaturaTeste[] = ['pendente', 'em_teste', 'suspensa', 'cancelada', 'encerrada'];

const avisar = (ctx: ReturnType<typeof contextoDeSistema>, id: string, o: { valorAtual?: number } = {}) =>
  repos().assinaturas.gravarAviso(ctx, { id, valorAtual: 1999, valorNovo: 3999, vigencia: F, agora: AGORA, ...o });

describe('gravarAviso', () => {
  it('grava uma vez em ativa e em_carencia, sem mudar valor, estado nem datas', async () => {
    for (const estado of ['ativa', 'em_carencia'] as const) {
      const s = await criarSalaoComAssinatura(estado, PROMO);
      const antes = await lerAssinatura(s.assinaturaId);
      expect(await avisar(s.ctx, s.assinaturaId)).toBe(true);
      const depois = await lerAssinatura(s.assinaturaId);
      expect(depois).toEqual({ ...antes, reajusteValorCentavos: 3999, reajusteEm: F, reajusteAvisadoEm: AGORA, atualizadoEm: AGORA });
      expect(await avisar(s.ctx, s.assinaturaId)).toBe(false);
      expect(await lerAssinatura(s.assinaturaId)).toEqual(depois);
    }
  });

  it('não grava em outro estado, com outro valor atual ou a partir de outro salão', async () => {
    for (const estado of ESTADOS_SEM_REAJUSTE) {
      const s = await criarSalaoComAssinatura(estado, PROMO);
      expect(await avisar(s.ctx, s.assinaturaId), estado).toBe(false);
    }
    const s = await criarSalaoComAssinatura('ativa', PROMO);
    const outro = await criarSalaoComAssinatura('ativa', PROMO);
    expect(await avisar(s.ctx, s.assinaturaId, { valorAtual: 2000 })).toBe(false);
    expect(await avisar(outro.ctx, s.assinaturaId)).toBe(false);
    expect((await lerAssinatura(s.assinaturaId)).reajusteEm).toBeNull();
  });
});

describe('gravarReajusteAplicado', () => {
  const aplicar = (ctx: ReturnType<typeof contextoDeSistema>, id: string, provedorId: string, valorAnterior = 1999) =>
    repos().assinaturas.gravarReajusteAplicado(ctx, { id, provedorId, valorAnterior, agora: F });

  it('troca só o valor, mantendo o contrato da promoção; repetir não tem efeito', async () => {
    const provedorId = `p-${randomUUID()}`;
    const s = await criarSalaoComAssinatura('ativa', { ...AVISADA, provedorAssinaturaId: provedorId });
    const antes = await lerAssinatura(s.assinaturaId);
    expect(await aplicar(s.ctx, s.assinaturaId, provedorId)).toBe(true);
    const depois = await lerAssinatura(s.assinaturaId);
    expect(depois).toEqual({ ...antes, valorCentavos: 3999, atualizadoEm: F });
    expect(await aplicar(s.ctx, s.assinaturaId, provedorId)).toBe(false);
    expect(await lerAssinatura(s.assinaturaId)).toEqual(depois);
  });

  it('não grava sem aviso, com vínculo ou valor diferente, em outro estado ou de outro salão', async () => {
    const p = () => `p-${randomUUID()}`;
    const semAviso = p();
    const a = await criarSalaoComAssinatura('ativa', { ...PROMO, provedorAssinaturaId: semAviso });
    expect(await aplicar(a.ctx, a.assinaturaId, semAviso)).toBe(false);
    const pb = p();
    const b = await criarSalaoComAssinatura('ativa', { ...AVISADA, provedorAssinaturaId: pb });
    expect(await aplicar(b.ctx, b.assinaturaId, 'outro')).toBe(false);
    expect(await aplicar(b.ctx, b.assinaturaId, pb, 2000)).toBe(false);
    expect(await aplicar(a.ctx, b.assinaturaId, pb)).toBe(false);
    expect((await lerAssinatura(b.assinaturaId)).valorCentavos).toBe(1999);
    for (const estado of ESTADOS_SEM_REAJUSTE) {
      const pc = p();
      const c = await criarSalaoComAssinatura(estado, { ...AVISADA, provedorAssinaturaId: pc });
      expect(await aplicar(c.ctx, c.assinaturaId, pc), estado).toBe(false);
    }
  });
});

describe('varreduras', () => {
  const R = repoAssinaturaSistema();

  it('listarParaAviso: só ativa/em_carencia com promoção, sem aviso, abaixo do valor novo e perto do fim', async () => {
    const { salaoId, s } = await criarSalaoD40();
    const id = await criarAssinaturaEm(salaoId, 'ativa', PROMO);
    const carencia = await criarSalaoComAssinatura('em_carencia', PROMO);
    const fora = await Promise.all([
      ...ESTADOS_SEM_REAJUSTE.map((e) => criarSalaoComAssinatura(e, PROMO)),
      criarSalaoComAssinatura('ativa', { testeFimEm: FIM_TESTE, valorCentavos: 1999 }),
      criarSalaoComAssinatura('ativa', AVISADA),
      criarSalaoComAssinatura('ativa', { ...PROMO, testeFimEm: null }),
      criarSalaoComAssinatura('ativa', { ...PROMO, testeFimEm: new Date(FIM_TESTE.getTime() + 10 * DIA_MS) }),
    ]);
    const lista = await R.listarParaAviso(AGORA, 3999, null, 1000);
    const ids = lista.map((x) => x.id);
    expect(ids).toEqual([...ids].sort());
    for (const f of fora) expect(ids).not.toContain(f.assinaturaId);
    expect(lista.find((x) => x.id === id)).toEqual({
      id,
      salaoId,
      valorCentavos: 1999,
      meses: 12,
      testeFimEm: FIM_TESTE,
      nomeSalao: expect.any(String),
      fuso: 'America/Sao_Paulo',
      emailGestor: s.gestor.email,
    });
    expect(lista.find((x) => x.id === carencia.assinaturaId)?.emailGestor).toBeNull();
    // Sem aumento, ninguém é avisado; o cursor e o limite valem.
    expect((await R.listarParaAviso(AGORA, 1999, null, 1000)).map((x) => x.id)).not.toContain(id);
    expect((await R.listarParaAviso(AGORA, 3999, id, 1000)).map((x) => x.id)).not.toContain(id);
    expect(await R.listarParaAviso(AGORA, 3999, null, 1)).toHaveLength(1);
  });

  it('listarParaReajuste: avisada, com vínculo, ainda não aplicada e a até 5 dias da vigência', async () => {
    const provedorId = `p-${randomUUID()}`;
    const s = await criarSalaoComAssinatura('ativa', { ...AVISADA, provedorAssinaturaId: provedorId });
    const p = () => ({ provedorAssinaturaId: `p-${randomUUID()}` });
    const fora = await Promise.all([
      ...ESTADOS_SEM_REAJUSTE.map((e) => criarSalaoComAssinatura(e, { ...AVISADA, ...p() })),
      criarSalaoComAssinatura('ativa', { ...PROMO, ...p() }),
      criarSalaoComAssinatura('ativa', AVISADA),
      criarSalaoComAssinatura('ativa', { ...AVISADA, valorCentavos: 3999, ...p() }),
    ]);
    const limite = new Date(F.getTime() - 5 * DIA_MS);
    const lista = await R.listarParaReajuste(limite, null, 1000);
    expect(lista.find((x) => x.id === s.assinaturaId)).toEqual({
      id: s.assinaturaId,
      salaoId: s.salaoId,
      provedorId,
      valorCentavos: 1999,
      reajusteValorCentavos: 3999,
      vigencia: F,
    });
    for (const f of fora) expect(lista.map((x) => x.id)).not.toContain(f.assinaturaId);
    expect((await R.listarParaReajuste(new Date(limite.getTime() - 1), null, 1000)).map((x) => x.id)).not.toContain(s.assinaturaId);
    expect((await R.listarParaReajuste(limite, s.assinaturaId, 1000)).map((x) => x.id)).not.toContain(s.assinaturaId);
  });
});

describe('leituras', () => {
  it('lerDetalhe e lerEstadoBruto trazem promoção e reajuste só do próprio salão', async () => {
    const s = await criarSalaoComAssinatura('ativa', AVISADA);
    const outro = await criarSalaoComAssinatura('ativa', {});
    const reajuste = { valorCentavos: 3999, em: F };
    expect((await repos().assinaturas.lerDetalhe(s.ctx)).assinatura?.valor).toEqual({
      valorCentavos: 1999,
      promocao: { valorCentavos: 1999, meses: 12 },
      reajuste,
      testeFimEm: FIM_TESTE,
    });
    expect((await repos().assinaturas.lerEstadoBruto(s.ctx)).assinatura?.reajuste).toEqual(reajuste);
    expect((await repos().assinaturas.lerEstadoBruto(outro.ctx)).assinatura?.reajuste).toBeNull();
  });
});
