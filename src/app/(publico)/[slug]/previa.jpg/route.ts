import { servirPrevia } from '@/server/divulgacao/previa';

// Imagem de prévia do link do salão (D-052 RN-10..RN-14): pública, gerada na requisição.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(_request: Request, contexto: { params: Promise<{ slug: string }> }): Promise<Response> {
  return servirPrevia((await contexto.params).slug);
}
