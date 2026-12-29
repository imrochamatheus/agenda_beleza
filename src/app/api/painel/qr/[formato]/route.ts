import { ehFormatoDoQr } from '@/server/salao/divulgacao';
import { baixarQrDoSalao } from '@/server/salao/divulgacao.acao';

// Download do QR code do salão DA SESSÃO (D-052 RN-25): a query é ignorada, nada escolhe outro salão. Fica em
// /api, fora do proxy, para o navegador não baixar o HTML do login como arquivo.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const vazia = (status: number) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });

export async function GET(_request: Request, contexto: { params: Promise<{ formato: string }> }): Promise<Response> {
  const { formato } = await contexto.params;
  if (!ehFormatoDoQr(formato)) return vazia(404);
  const r = await baixarQrDoSalao(formato);
  return r.ok ? r.dados : vazia(r.status);
}
