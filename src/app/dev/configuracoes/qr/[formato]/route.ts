import { vitrineHabilitada } from '@/server/env';
import { arquivoDoQr, ehFormatoDoQr } from '@/server/salao/divulgacao';

import { slugDaDemonstracao } from '../../demonstracao';

// Download do QR da vitrine /dev/configuracoes (D-052), sem sessão nem banco. 404 sem a vitrine.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request, contexto: { params: Promise<{ formato: string }> }): Promise<Response> {
  const { formato } = await contexto.params;
  if (!vitrineHabilitada(process.env) || !ehFormatoDoQr(formato)) return new Response(null, { status: 404 });
  return arquivoDoQr(slugDaDemonstracao(new URL(request.url).searchParams.get('slug')), formato);
}
