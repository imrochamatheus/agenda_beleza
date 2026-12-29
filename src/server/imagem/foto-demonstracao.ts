import sharp from 'sharp';

/** Foto gerada em memória para `/dev/previa` (D-052): os círculos mostram se o corte distorceu a imagem. */
export async function fotoDeDemonstracao(formato: 'larga' | 'retrato'): Promise<Uint8Array> {
  const [l, a] = formato === 'larga' ? [1600, 1067] : [1200, 1600];
  const r = Math.min(l, a) / 8;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${l}" height="${a}"><rect width="${l}" height="${a}" fill="#e8d5c4"/>` +
    `<g fill="#a67b5b"><circle cx="${l / 2}" cy="${a / 2}" r="${r}"/><circle cx="${l / 4}" cy="${a / 4}" r="${r}"/>` +
    `<circle cx="${(3 * l) / 4}" cy="${(3 * a) / 4}" r="${r}"/></g></svg>`;
  return new Uint8Array(await sharp(Buffer.from(svg)).webp().toBuffer());
}
