import { vitrineHabilitada } from '@/server/env';
import { fotoDeDemonstracao } from '@/server/imagem/foto-demonstracao';
import { gerarPrevia } from '@/server/imagem/previa';
import { LIMITES_SALAO } from '@/server/salao/tipos';

// Vitrine da imagem de prévia (D-052): `?nome=…&foto=larga|retrato` (sem `foto`, a versão tipográfica). Sem banco.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request): Promise<Response> {
  if (!vitrineHabilitada(process.env)) return new Response(null, { status: 404 });
  const q = new URL(request.url).searchParams;
  const nome = (q.get('nome') ?? 'Studio Exemplo').slice(0, LIMITES_SALAO.nome.max);
  const formato = q.get('foto');
  const foto = formato === 'larga' || formato === 'retrato' ? await fotoDeDemonstracao(formato) : null;
  return new Response(new Uint8Array(await gerarPrevia(nome, foto)), {
    headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store' },
  });
}
