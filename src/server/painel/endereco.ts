import { ROTAS } from '@/config/navegacao';

/**
 * Endereço da página do salão para divulgar (D-054 RN-22): origem de APP_URL + caminho do slug ATUAL, nunca o
 * Host da requisição. APP_URL ausente, inválida ou fora de http(s) → o caminho relativo, sem falhar (D-6).
 */
export function enderecoDoSalao(appUrl: string | undefined, slug: string): { texto: string; absoluto: boolean } {
  const caminho = ROTAS.salaoPublico(slug);
  try {
    const base = new URL(appUrl ?? '');
    if (base.protocol === 'http:' || base.protocol === 'https:') {
      return { texto: `${base.origin}${caminho}`, absoluto: true };
    }
  } catch {
    // Cai no caminho relativo.
  }
  return { texto: caminho, absoluto: false };
}
