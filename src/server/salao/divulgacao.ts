// Link e QR code do salão no painel (D-052 RN-22..RN-26). Só leituras: valem também com o salão suspenso.
import { ROTAS } from '@/config/navegacao';
import { exigirPermissao } from '@/server/auth/permissoes';
import { urlAbsoluta } from '@/server/divulgacao/url';
import { matrizParaPng } from '@/server/imagem/qr-png';
import { repos } from '@/server/repos';
import { gerarQrSvg, matrizQr, qrSvgArquivo } from '@/server/qr';
import { decidirAgendamento } from '@/server/reserva-publica/estado';
import { criarPublicoContext } from '@/server/tenant/context';
import type { TenantContext } from '@/server/tenant/context';

export const ROTULO_QR = 'QR code do link da sua página';

export type LinkDoSalao = { url: string; qrSvg: string };
export type Divulgacao = LinkDoSalao & { disponivel: boolean };
export type FormatoDoQr = 'png' | 'svg';

export function linkDoSalao(slug: string): LinkDoSalao {
  const url = urlAbsoluta(ROTAS.salaoPublico(slug));
  return { url, qrSvg: gerarQrSvg(url, ROTULO_QR) };
}

/** `slug` = o atual do salão do contexto. `disponivel` é a mesma decisão da página pública. */
export async function lerDivulgacao(ctx: TenantContext, slug: string, agora: Date): Promise<Divulgacao> {
  exigirPermissao(ctx, 'salao.configurar');
  const decisao = await decidirAgendamento(criarPublicoContext(ctx.salaoId, slug), agora);
  return { ...linkDoSalao(slug), disponivel: decisao.disponivel };
}

export function ehFormatoDoQr(formato: string): formato is FormatoDoQr {
  return formato === 'png' || formato === 'svg';
}

/** Arquivo do salão do contexto, sempre com o slug atual. */
export async function qrDoSalao(ctx: TenantContext, formato: FormatoDoQr): Promise<Response> {
  exigirPermissao(ctx, 'salao.configurar');
  return arquivoDoQr(await repos().saloes.slugAtual(ctx), formato);
}

/** Download `qr-{slug}.png|svg` com o link completo do salão. */
export async function arquivoDoQr(slug: string, formato: FormatoDoQr): Promise<Response> {
  const url = urlAbsoluta(ROTAS.salaoPublico(slug));
  const corpo = formato === 'png' ? new Uint8Array(await matrizParaPng(matrizQr(url))) : qrSvgArquivo(url, ROTULO_QR);
  return new Response(corpo, {
    headers: {
      'content-type': formato === 'png' ? 'image/png' : 'image/svg+xml; charset=utf-8',
      'content-disposition': `attachment; filename="qr-${slug}.${formato}"`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
