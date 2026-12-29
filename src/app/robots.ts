import type { MetadataRoute } from 'next';

import { urlAbsoluta } from '@/server/divulgacao/url';

// D-052 RN-21. `force-dynamic`: sem isso o build gravaria o APP_URL padrão.
export const dynamic = 'force-dynamic';

const BLOQUEADOS = ['/painel', '/admin', '/api', '/dev'];

/**
 * Bloqueio por segmento (`/painel$`, `/painel/`, `/painel?`): um salão `/painel-da-beleza` fica livre. As fotos
 * públicas vencem `/api/` por serem a regra mais longa (RFC 9309).
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/api/fotos/'],
      disallow: BLOQUEADOS.flatMap((p) => [`${p}$`, `${p}/`, `${p}?`]),
    },
    sitemap: urlAbsoluta('/sitemap.xml'),
  };
}
