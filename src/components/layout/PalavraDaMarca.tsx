import { PALAVRA } from '@/lib/marca';
import { siteConfig } from '@/lib/site';

const { viewBox, circulo, traco, estrela, base } = PALAVRA;
const ALTURA = 'var(--altura-da-palavra, 2.25rem)';

// Em `style`, e não num CSS module: um CSS compartilhado entre a `/` e as telas internas faz o build
// juntar os dois pacotes, e as telas internas passam a baixar a fonte da página inicial (D-053 CA-28).
const CAIXA = { flex: 'none', lineHeight: 1 } as const;
const DESENHO = {
  width: `calc(${ALTURA} * ${viewBox.largura} / ${viewBox.altura})`,
  height: ALTURA,
  // A base das letras coincide com a linha de base do texto ao lado; o p desce abaixo dela.
  verticalAlign: `calc(${ALTURA} * ${base - viewBox.altura} / ${viewBox.altura})`,
} as const;

/**
 * A marca desenhada (D-053 §4.1), na cor de texto de quem a contém. A altura vem de
 * `--altura-da-palavra`; a largura segue a proporção. O nome acessível é o do produto, lido uma vez.
 */
export function PalavraDaMarca() {
  return (
    <span style={CAIXA}>
      <svg
        role="img"
        aria-label={siteConfig.name}
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.largura} ${viewBox.altura}`}
        style={DESENHO}
      >
        <g fill="none" stroke="currentColor" strokeWidth={traco.largura} strokeLinecap="round">
          <circle {...circulo} />
          <path d={traco.d} />
        </g>
        <path
          d={estrela.d}
          fill="currentColor"
          stroke="currentColor"
          strokeWidth={estrela.contorno}
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
