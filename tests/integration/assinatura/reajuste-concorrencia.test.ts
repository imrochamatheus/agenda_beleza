import { afterAll, describe, expect, it } from 'vitest';

import { cancelarAssinatura } from '@/server/assinatura/cancelar';
import type { PortaMercadoPago } from '@/server/integrations/mercadopago/port';
import { encerrarPrisma } from '@/server/repos/db';

import { lerAssinatura, transicoesDe } from '../../support/assinatura';
import { AVISADA, F, PROMO, antesDe, caixaDeSaida, mp, promocional, rodar } from './apoio-reajuste';

// D-055 CA-22: job × job e job × cancelamento, sem impasse, sem erro e sem gravar em assinatura cancelada.

afterAll(async () => {
  await encerrarPrisma();
});

const AVISAR = antesDe(F, 35);
const APLICAR = antesDe(F, 5);
const CANCELAR = new Date(APLICAR.getTime() + 1000);
const rejeitadas = (rs: PromiseSettledResult<unknown>[]) =>
  rs.filter((r) => r.status === 'rejected').map((r) => String((r as PromiseRejectedResult).reason));

describe('concorrência do reajuste', () => {
  it('10 jobs em paralelo: um aviso gravado', async () => {
    const s = await promocional('ativa', PROMO);
    const email = caixaDeSaida();
    const rs = await Promise.all(Array.from({ length: 10 }, () => rodar(AVISAR, [s.assinaturaId], { email })));
    expect(rs.reduce((n, r) => n + r.resumo.avisadas, 0)).toBe(1);
    // Repetido só com a mesma informação (RN-11); em produção a fila exclusive impede dois jobs.
    expect(new Set(email.enviados.map((m) => m.texto)).size).toBe(1);
    expect(await lerAssinatura(s.assinaturaId)).toMatchObject({ valorCentavos: 1999, reajusteValorCentavos: 3999, reajusteEm: F });
  });

  it('10 jobs em paralelo: o valor novo é gravado uma vez, sem falha', async () => {
    const s = await promocional('ativa', AVISADA);
    const rs = await Promise.all(Array.from({ length: 10 }, () => rodar(APLICAR, [s.assinaturaId])));
    expect(rs.reduce((n, r) => n + r.resumo.aplicadas, 0)).toBe(1);
    expect(rs.reduce((n, r) => n + r.resumo.falhas, 0)).toBe(0);
    expect((await lerAssinatura(s.assinaturaId)).valorCentavos).toBe(3999);
    expect((await mp.consultarAssinatura(s.simId)).valorCentavos).toBe(3999);
  });

  it.each([['aviso', PROMO, AVISAR], ['aplicação', AVISADA, APLICAR]] as const)('%s × cancelamento em paralelo, 10 vezes', async (_n, campos, agora) => {
    for (let i = 0; i < 10; i++) {
      const s = await promocional('ativa', campos);
      const rs = await Promise.allSettled([
        rodar(agora, [s.assinaturaId]),
        cancelarAssinatura(s.ctx, {}, CANCELAR, { mp }),
        rodar(agora, [s.assinaturaId]),
      ]);
      expect(rejeitadas(rs)).toEqual([]);
      expect(rs[1]).toMatchObject({ value: { resultado: 'cancelada' } });
      const a = await lerAssinatura(s.assinaturaId);
      expect(a.estado).toBe('cancelada');
      // A última escrita é a do cancelamento: o job nunca grava numa cancelada.
      expect(a.atualizadoEm).toEqual(CANCELAR);
      expect(await transicoesDe(s.assinaturaId)).toHaveLength(1);
      expect((await mp.consultarAssinatura(s.simId)).estado).toBe('cancelada');
    }
  });

  it('cancelamento confirmado entre a alteração no provedor e a gravação: 0 linhas', async () => {
    const s = await promocional('ativa', AVISADA);
    const porta: PortaMercadoPago = {
      ...mp,
      alterarValor: async (id, v) => {
        await mp.alterarValor(id, v);
        expect(await cancelarAssinatura(s.ctx, {}, CANCELAR, { mp })).toMatchObject({ resultado: 'cancelada' });
      },
    };
    const r = await rodar(APLICAR, [s.assinaturaId], { mp: porta });
    expect(r.codigos).toEqual(['assinatura.reajuste_adiado:linha_mudou']);
    expect(await lerAssinatura(s.assinaturaId)).toMatchObject({ estado: 'cancelada', valorCentavos: 1999, atualizadoEm: CANCELAR });
  });
});
