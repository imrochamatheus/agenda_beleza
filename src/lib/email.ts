import { z } from 'zod';

// Regra única de e-mail do projeto (D-057 §2.1). Pura (só zod): usada pelo login, pelos cadastros e pela
// cliente da reserva. Nunca copiar o esquema: importar daqui. Componentes cliente não importam este módulo
// (levaria o zod ao navegador): usam os limites de `LIMITES_CLIENTE`.

export const EMAIL_MAX = 254;

/** Aparado, minúsculas, até 254 caracteres e formato válido. */
export const esquemaEmail = z.string().trim().toLowerCase().max(EMAIL_MAX).pipe(z.email());

/** E-mail opcional normalizado: ausente, null, '' ou só espaços → null; inválido → undefined. */
export function normalizarEmailOpcional(v: unknown): string | null | undefined {
  if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) {
    return null;
  }
  const r = esquemaEmail.safeParse(v);
  return r.success ? r.data : undefined;
}
