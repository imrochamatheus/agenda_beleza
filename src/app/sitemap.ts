import type { MetadataRoute } from 'next';

import { ROTAS } from '@/config/navegacao';
import { urlAbsoluta } from '@/server/divulgacao/url';

// `force-dynamic`: sem isso o build gravaria o APP_URL padrão (D-052 RN-1).
export const dynamic = 'force-dynamic';

/** Só as páginas fixas: a plataforma não publica a lista de salões (D-052 R2-8). */
export default function sitemap(): MetadataRoute.Sitemap {
  return [ROTAS.inicio, ROTAS.termos, ROTAS.privacidade].map((caminho) => ({ url: urlAbsoluta(caminho) }));
}
