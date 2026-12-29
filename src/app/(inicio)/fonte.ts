// Fonte só da página inicial (D-053): fora de `fontes.ts` para as telas internas não a baixarem.
// Só `page.tsx` importa este módulo. Trocar a fonte da página é trocar o arquivo aqui.
import localFont from 'next/font/local';

/** Outfit (sem serifa, geométrica): títulos e corpo da `/`. */
export const fonteInicio = localFont({
  src: '../_fontes/outfit-latin-wght-normal.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--fonte-inicio',
  fallback: ['system-ui', 'sans-serif'],
  adjustFontFallback: 'Arial',
});
