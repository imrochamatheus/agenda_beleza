// Geometria da marca (D-053 RN-5): fonte única da palavra e da letra p com estrela. Puro, sem React e
// sem cores: quem usa informa a cor. Desenhos de referência em docs/demandas/D-053/referencia/.

export type FormaDaMarca = {
  /** Traço aberto, com pontas redondas. */
  readonly traco: { readonly d: string; readonly largura: number };
  /** Estrela cheia; o contorno da mesma cor arredonda as pontas. */
  readonly estrela: { readonly d: string; readonly contorno: number };
};

/** A palavra inteira. O viewBox corta as 20 unidades vazias à esquerda da referência. */
export const PALAVRA = {
  viewBox: { x: 20, y: 0, largura: 227, altura: 144 },
  /** y da linha de base das letras, no fim do traço; o p desce daí até o pé do desenho. */
  base: 100,
  circulo: { cx: 53, cy: 67, r: 26 },
  traco: {
    d: 'M27 67V136M104 15V93M138 46V93M166 93V61a18.500 20 0 0 1 37 0V93M203 61a18.500 20 0 0 1 37 0V93',
    largura: 14,
  },
  estrela: {
    d: 'M136.31 4.74 L142.53 12.76 L152.69 12.72 L146.98 21.12 L150.15 30.77 L140.40 27.94 L132.21 33.93 L131.88 23.78 L123.65 17.84 L133.20 14.40Z',
    contorno: 4.65,
  },
} as const satisfies FormaDaMarca & Record<string, unknown>;

/** A letra p com estrela, num quadro de 100 × 100. */
export const LETRA = {
  lado: 100,
  traco: { d: 'M26 91V42a27 27 0 0 1 22-26.500M26 42a27 27 0 0 0 51.500 10', largura: 13 },
  estrela: {
    d: 'M76.30 8.66 L79.96 18.83 L90.25 22.13 L81.71 28.76 L81.75 39.57 L72.81 33.50 L62.54 36.87 L65.55 26.49 L59.17 17.77 L69.97 17.42Z',
    contorno: 4.95,
  },
} as const satisfies FormaDaMarca & Record<string, unknown>;

export type ComposicaoDoIcone = { readonly raio: number; readonly margem: number; readonly escala: number };

/** Ícone da aba: letra maior, para o p e a estrela se separarem a 16 px. */
export const ICONE_DA_ABA: ComposicaoDoIcone = { raio: 23, margem: 9.5, escala: 0.81 };
/** Ícone do celular: fundo até as bordas, porque o sistema recorta os cantos. */
export const ICONE_DO_CELULAR: ComposicaoDoIcone = { raio: 0, margem: 16, escala: 0.68 };

export type CoresDoIcone = { readonly fundo: string; readonly letra: string; readonly estrela: string };

/** SVG completo do ícone; os arquivos de `src/app/` são gerados daqui por `npm run icones`. */
export function svgDoIcone({ raio, margem, escala }: ComposicaoDoIcone, cores: CoresDoIcone): string {
  const { lado, traco, estrela } = LETRA;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}">`,
    `<rect width="${lado}" height="${lado}"${raio > 0 ? ` rx="${raio}"` : ''} fill="${cores.fundo}"/>`,
    `<g transform="translate(${margem} ${margem}) scale(${escala})" stroke-linejoin="round">`,
    `<path d="${traco.d}" fill="none" stroke="${cores.letra}" stroke-width="${traco.largura}" stroke-linecap="round"/>`,
    `<path d="${estrela.d}" fill="${cores.estrela}" stroke="${cores.estrela}" stroke-width="${estrela.contorno}"/>`,
    '</g></svg>\n',
  ].join('');
}
