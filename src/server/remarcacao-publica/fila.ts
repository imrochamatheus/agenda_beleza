import { enfileirar as enfileirarPadrao } from '@/server/queue/client';
import { FILA } from '@/server/queue/filas';

/**
 * Enfileira, DEPOIS do commit, o e-mail ao gestor (D-058 RN-19). Nunca lança: a remarcação já está gravada e a
 * marca no painel cobre a perda. O log leva só ids.
 */
export async function enfileirarAviso(
  d: { salaoId: string; remarcacaoId: string },
  enviar: typeof enfileirarPadrao = enfileirarPadrao,
): Promise<void> {
  try {
    await enviar(FILA.avisoRemarcacao, d, { chave: d.remarcacaoId });
  } catch {
    console.error(JSON.stringify({ evento: 'remarcacao.fila_indisponivel', em: new Date().toISOString(), ...d }));
  }
}
