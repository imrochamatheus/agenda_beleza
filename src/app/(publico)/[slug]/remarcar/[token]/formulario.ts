import { CAMPOS_REMARCACAO } from '@/server/remarcacao-publica/tipos';
import type { VisaoRemarcacao } from '@/server/remarcacao-publica/tipos';
import type { ParametrosBrutos } from '@/server/reserva-publica/passos';

// Conversão pura do envio (D-058). Sem next/*, sem banco.

/** null antes do primeiro envio: vale a visão da página (GET). */
export type EstadoRemarcacao = VisaoRemarcacao | null;
export type AcaoRemarcar = (anterior: EstadoRemarcacao, formData: FormData) => Promise<EstadoRemarcacao>;

/** Só campos de texto; um campo repetido vira lista e é recusado por quem lê. */
export function lerFormulario(fd: FormData): { slug: string; token: string; params: ParametrosBrutos } {
  const params: ParametrosBrutos = {};
  for (const nome of new Set(fd.keys())) {
    const valores = fd.getAll(nome).filter((v): v is string => typeof v === 'string');
    params[nome] = valores.length === 1 ? valores[0] : valores;
  }
  const texto = (nome: string) => (typeof params[nome] === 'string' ? params[nome] : '');
  return { slug: texto(CAMPOS_REMARCACAO.slug), token: texto(CAMPOS_REMARCACAO.token), params };
}
