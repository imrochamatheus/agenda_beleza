import { describe, expect, it } from 'vitest';

import { LIMITES_CLIENTE } from '@/server/clientes/tipos';

import { EMAIL_MAX, esquemaEmail, normalizarEmailOpcional } from './email';

const comTamanho = (n: number) => {
  const dominio = `${'d'.repeat(60)}.${'e'.repeat(60)}.${'f'.repeat(60)}.com`;
  return `${'a'.repeat(n - dominio.length - 1)}@${dominio}`;
};

describe('regra única de e-mail (D-057)', () => {
  it('apara e põe em minúsculas', () => {
    expect(esquemaEmail.parse(' Maria@Exemplo.COM ')).toBe('maria@exemplo.com');
    expect(normalizarEmailOpcional(' Maria@Exemplo.COM ')).toBe('maria@exemplo.com');
  });

  it.each([undefined, null, '', '   ', '\n\t'])('%j é "sem e-mail"', (v) => {
    expect(normalizarEmailOpcional(v)).toBeNull();
  });

  it.each(['maria', 'maria@', '@x.com', 'a b@x.com', 'a@x', 42, {}, ['a@x.com']])('%j é inválido', (v) => {
    expect(normalizarEmailOpcional(v)).toBeUndefined();
  });

  it('aceita 254 caracteres e recusa 255', () => {
    expect(comTamanho(254)).toHaveLength(EMAIL_MAX);
    expect(normalizarEmailOpcional(comTamanho(254))).toBe(comTamanho(254));
    expect(normalizarEmailOpcional(comTamanho(255))).toBeUndefined();
  });

  it('os limites dos formulários acompanham a regra: o corte do eco nunca torna válido um endereço longo demais', () => {
    expect(LIMITES_CLIENTE.emailMax).toBe(EMAIL_MAX);
    expect(LIMITES_CLIENTE.emailEco).toBeGreaterThan(EMAIL_MAX);
  });
});
