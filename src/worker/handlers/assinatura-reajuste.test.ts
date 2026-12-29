import { describe, expect, it, vi } from 'vitest';

import { ErroPayloadInvalido } from '@/server/queue/erros';

import { assinaturaReajuste, criarAssinaturaReajuste } from './assinatura-reajuste';
import type { DependenciasAssinaturaReajuste } from './assinatura-reajuste';
import type { ContextoJob } from './tipos';

const AGORA = new Date('2027-12-11T00:17:00Z');
const ctx = () => {
  const log = vi.fn<ContextoJob['log']>();
  const c: ContextoJob = { id: 'j', fila: 'assinatura-reajuste', tentativa: 1, tentativasMaximas: 5, agendadoPara: AGORA, sinal: new AbortController().signal, log };
  return { c, log };
};

describe('assinatura-reajuste (D-055)', () => {
  it('fila exclusive, de hora em hora e payload vazio', () => {
    expect([assinaturaReajuste.fila, assinaturaReajuste.politica, assinaturaReajuste.cron]).toEqual(['assinatura-reajuste', 'exclusive', '17 * * * *']);
    expect(assinaturaReajuste.validarPayload({})).toEqual({});
    expect(() => assinaturaReajuste.validarPayload({ a: 1 })).toThrow(ErroPayloadInvalido);
  });

  it('injeta o relógio e repassa o sinal e o log do job', async () => {
    const { c, log } = ctx();
    const processar = vi.fn<NonNullable<DependenciasAssinaturaReajuste['processar']>>(async (_a, d) => d.log?.('assinatura.reajustes', { avisadas: 1 }));
    await criarAssinaturaReajuste({ agora: () => AGORA, processar }).processar({}, c);
    expect(processar.mock.calls[0][0]).toBe(AGORA);
    expect(processar.mock.calls[0][1].sinal).toBe(c.sinal);
    expect(log).toHaveBeenCalledWith('assinatura.reajustes', { avisadas: 1 });
  });

  it('erro da varredura propaga (o pg-boss reexecuta)', async () => {
    const { c } = ctx();
    await expect(criarAssinaturaReajuste({ processar: async () => { throw new Error('x'); } }).processar({}, c)).rejects.toThrow('x');
  });
});
