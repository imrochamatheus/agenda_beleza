import { createHmac, timingSafeEqual } from 'node:crypto';

import { ehUuid } from '@/server/repos/ids';

// Token do link de remarcação (D-058 RN-1): base64url de 16 bytes do id da reserva + 32 bytes de HMAC-SHA256,
// 64 caracteres. O prefixo de domínio e o salão entram no HMAC; o token de avaliação (43 caracteres, outro
// prefixo) nunca vale aqui. Determinístico e sem tabela. Nunca vai para log, erro, job ou e-mail.

const FORMATO = /^[A-Za-z0-9_-]{64}$/;
const BYTES_DO_ID = 16;

export type TokenLido = { reservaId: string; mac: Buffer };

const assinar = (segredo: string, salaoId: string, reservaId: string): Buffer =>
  createHmac('sha256', segredo).update(`remarcacao-publica:${salaoId.toLowerCase()}:${reservaId.toLowerCase()}`).digest();

export function gerarTokenRemarcacao(segredo: string, salaoId: string, reservaId: string): string {
  if (!ehUuid(reservaId)) throw new RangeError('gerarTokenRemarcacao: reserva malformada');
  const id = Buffer.from(reservaId.replaceAll('-', ''), 'hex');
  return Buffer.concat([id, assinar(segredo, salaoId, reservaId)]).toString('base64url');
}

/** Só o formato, antes de qualquer consulta. O id lido só vale depois de `conferirTokenRemarcacao`. */
export function lerTokenRemarcacao(t: unknown): TokenLido | null {
  if (typeof t !== 'string' || !FORMATO.test(t)) return null;
  const bytes = Buffer.from(t, 'base64url');
  const h = bytes.subarray(0, BYTES_DO_ID).toString('hex');
  const reservaId = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  return ehUuid(reservaId) ? { reservaId, mac: bytes.subarray(BYTES_DO_ID) } : null;
}

/** Tempo constante. */
export function conferirTokenRemarcacao(segredo: string, salaoId: string, lido: TokenLido): boolean {
  return timingSafeEqual(assinar(segredo, salaoId, lido.reservaId), lido.mac);
}
