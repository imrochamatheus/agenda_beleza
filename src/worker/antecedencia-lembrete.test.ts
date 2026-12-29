import { afterEach, describe, expect, it, vi } from 'vitest';

import { antecedenciaLembreteMs } from './antecedencia-lembrete';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('antecedenciaLembreteMs (D-056 CA-3)', () => {
  it('lê LEMBRETE_ANTECEDENCIA_HORAS a cada chamada; vazia vale 24 h', () => {
    vi.stubEnv('LEMBRETE_ANTECEDENCIA_HORAS', '');
    expect(antecedenciaLembreteMs()).toBe(86_400_000);
    vi.stubEnv('LEMBRETE_ANTECEDENCIA_HORAS', '48');
    expect(antecedenciaLembreteMs()).toBe(172_800_000);
  });

  it('valor inválido lança citando a variável', () => {
    vi.stubEnv('LEMBRETE_ANTECEDENCIA_HORAS', '73');
    expect(() => antecedenciaLembreteMs()).toThrow('LEMBRETE_ANTECEDENCIA_HORAS');
  });
});
