// Imagem de prévia do link do salão, 1200×630 (D-052 §3.5). TUDO o que depende da marca (cores, palavra "Plim",
// fonte e geometria) fica neste módulo. O texto vira contornos embutidos (`fonte/outfit-600.json`): nenhuma fonte do
// sistema, nenhuma rede e nenhum texto do salão dentro do SVG.
import sharp from 'sharp';
import type { OverlayOptions } from 'sharp';

import { DIMENSOES_PREVIA } from '@/server/divulgacao/metadados';

import OUTFIT from './fonte/outfit-600.json';
import { LIMITE_PIXELS } from './processar';

const FUNDO = '#4a66d4';
const TEXTO = '#ffffff';
const ESTRELA = '#ffe14a';

const { largura: LARGURA, altura: ALTURA } = DIMENSOES_PREVIA;
const CENTRO = LARGURA / 2;
/** Todo o texto fica em x = 310..890: cabe no recorte quadrado das miniaturas. */
const LARGURA_TEXTO = 580;
const FOTO = { altura: 360, larguraRetrato: 630, proporcaoMinima: 1.2 };

export type ModoDaPrevia = 'comFoto' | 'semFoto';
type Nivel = readonly [corpo: number, entrelinha: number, maxLinhas: number];
type Faixa = { y: number; altura: number };

/** Do maior ao menor; só o último nível quebra dentro da palavra. */
const NIVEIS: Record<ModoDaPrevia, readonly Nivel[]> = {
  comFoto: [[84, 90, 2], [68, 76, 2], [52, 58, 3], [44, 50, 3], [36, 42, 4], [28, 34, 5]],
  semFoto: [[104, 112, 2], [88, 96, 2], [72, 80, 4], [56, 64, 5], [44, 52, 6], [36, 44, 8]],
};
const CAIXAS: Record<ModoDaPrevia, { nome: Faixa; marca: Faixa; soMarca: Faixa }> = {
  comFoto: { nome: { y: 370, altura: 180 }, marca: { y: 558, altura: 52 }, soMarca: { y: 390, altura: 200 } },
  semFoto: { nome: { y: 100, altura: 400 }, marca: { y: 524, altura: 56 }, soMarca: { y: 175, altura: 280 } },
};

// Avanço e contorno por caractere, e kerning por par de letras sem acento, em unidades da fonte.
const GLIFOS = OUTFIT.glifos as unknown as Record<string, [avanco: number, contorno: string]>;
const KERNING = OUTFIT.kern as Record<string, number>;

const semAcento = (c: string) => c.normalize('NFD')[0];
const kerning = (a: string, b: string) => KERNING[semAcento(a) + semAcento(b)] ?? 0;

/** Só o que a fonte desenha (símbolo sem glifo é omitido); '' se não sobrar letra nem número. */
function textoDesenhavel(nome: string): string {
  const texto = [...nome.normalize('NFC').replace(/\s+/gu, ' ')]
    .map((c) => [c, semAcento(c)].find((x) => Object.hasOwn(GLIFOS, x)) ?? '')
    .join('')
    .replace(/ +/g, ' ')
    .trim();
  return /[\p{L}\p{N}]/u.test(texto) ? texto : '';
}

/** Posição de cada caractere e largura total, em unidades da fonte. */
function posicionar(texto: string): { letras: { x: number; contorno: string }[]; largura: number } {
  let x = 0;
  let anterior = '';
  const letras = [...texto].map((c) => {
    if (anterior) x += kerning(anterior, c);
    const letra = { x, contorno: GLIFOS[c][1] };
    x += GLIFOS[c][0];
    anterior = c;
    return letra;
  });
  return { letras, largura: x };
}

const cabe = (texto: string, corpo: number) => (posicionar(texto).largura * corpo) / OUTFIT.unidades <= LARGURA_TEXTO;

/** Parte o texto em qualquer caractere, enchendo cada linha. */
function partir(texto: string, corpo: number): string[] {
  const linhas = [''];
  for (const c of texto) {
    if (cabe(linhas[linhas.length - 1] + c, corpo)) linhas[linhas.length - 1] += c;
    else linhas.push(c);
  }
  return linhas;
}

/** Quebra gulosa entre palavras; null se uma palavra não cabe e não pode ser partida. */
function quebrar(texto: string, corpo: number, naPalavra: boolean): string[] | null {
  const linhas: string[] = [];
  let atual = '';
  for (const palavra of texto.split(' ')) {
    const junto = atual ? `${atual} ${palavra}` : palavra;
    if (cabe(junto, corpo)) {
      atual = junto;
      continue;
    }
    if (atual) linhas.push(atual);
    atual = palavra;
    if (!cabe(palavra, corpo)) {
      if (!naPalavra) return null;
      linhas.push(...partir(palavra, corpo));
      atual = linhas.pop()!;
    }
  }
  return [...linhas, atual];
}

/** Maior nível em que o nome inteiro cabe na caixa; null = nome só de símbolos (a imagem mostra só a marca). */
export function comporNome(nome: string, modo: ModoDaPrevia): { corpo: number; entrelinha: number; linhas: string[] } | null {
  const texto = textoDesenhavel(nome);
  if (texto === '') return null;
  for (const [i, [corpo, entrelinha, maxLinhas]] of NIVEIS[modo].entries()) {
    const linhas = quebrar(texto, corpo, i === NIVEIS[modo].length - 1);
    if (linhas && linhas.length <= maxLinhas && linhas.length * entrelinha <= CAIXAS[modo].nome.altura) return { corpo, entrelinha, linhas };
  }
  // Palavras largas que sobram uma por linha: enche as linhas. 80 "W" ocupam 4 das 5 (com foto) no último nível.
  const [corpo, entrelinha] = NIVEIS[modo][NIVEIS[modo].length - 1];
  return { corpo, entrelinha, linhas: partir(texto, corpo) };
}

function linhaSvg(texto: string, corpo: number, base: number): string {
  const escala = corpo / OUTFIT.unidades;
  const { letras, largura } = posicionar(texto);
  const caminhos = letras.filter((l) => l.contorno).map((l) => `<path transform="translate(${l.x} 0)" d="${l.contorno}"/>`);
  // O eixo y da fonte cresce para cima.
  return `<g transform="translate(${CENTRO - (largura * escala) / 2} ${base}) scale(${escala} ${-escala})">${caminhos.join('')}</g>`;
}

/** A palavra desenhada "Plim" com a estrela (docs/demandas/D-052/referencia/plim-palavra.svg), centralizada. */
function marcaSvg({ y, altura }: Faixa): string {
  const largura = (altura * 227) / 144;
  return (
    `<svg x="${CENTRO - largura / 2}" y="${y}" width="${largura}" height="${altura}" viewBox="20 0 227 144">` +
    `<g fill="none" stroke="${TEXTO}" stroke-width="14" stroke-linecap="round"><circle cx="53" cy="67" r="26"/>` +
    '<path d="M27 67V136M104 15V93M138 46V93M166 93V61a18.500 20 0 0 1 37 0V93M203 61a18.500 20 0 0 1 37 0V93"/></g>' +
    '<path d="M136.31 4.74 L142.53 12.76 L152.69 12.72 L146.98 21.12 L150.15 30.77 L140.40 27.94 L132.21 33.93 L131.88 23.78 L123.65 17.84 L133.20 14.40Z" ' +
    `fill="${ESTRELA}" stroke="${ESTRELA}" stroke-width="4.65" stroke-linejoin="round"/></svg>`
  );
}

function textoSvg(nome: string, modo: ModoDaPrevia): string {
  const caixas = CAIXAS[modo];
  const composto = comporNome(nome, modo);
  if (composto === null) return marcaSvg(caixas.soMarca);
  const { corpo, entrelinha, linhas } = composto;
  const topo = caixas.nome.y + (caixas.nome.altura - linhas.length * entrelinha) / 2;
  // Linha de base que centraliza ascendente + descendente na entrelinha.
  const base = entrelinha / 2 + ((OUTFIT.ascendente + OUTFIT.descendente) * corpo) / OUTFIT.unidades / 2;
  return `<g fill="${TEXTO}">${linhas.map((l, i) => linhaSvg(l, corpo, topo + i * entrelinha + base)).join('')}</g>${marcaSvg(caixas.marca)}`;
}

/** Foto larga ocupa toda a faixa; retrato ou quadrada, 630 px no centro. Corte central, sem distorcer. */
async function camadaDaFoto(foto: Uint8Array): Promise<OverlayOptions> {
  const imagem = sharp(foto, { failOn: 'truncated', limitInputPixels: LIMITE_PIXELS });
  const { width, height } = await imagem.metadata();
  const largura = width / height >= FOTO.proporcaoMinima ? LARGURA : FOTO.larguraRetrato;
  const input = await imagem.resize(largura, FOTO.altura, { fit: 'cover' }).toBuffer();
  return { input, left: (LARGURA - largura) / 2, top: 0 };
}

/** JPEG 1200×630. Sem foto, versão só tipográfica. Foto ilegível lança: o chamador decide pela versão sem foto. */
export async function gerarPrevia(nome: string, foto: Uint8Array | null): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${LARGURA}" height="${ALTURA}">${textoSvg(nome, foto ? 'comFoto' : 'semFoto')}</svg>`;
  const camadas = foto ? [await camadaDaFoto(foto)] : [];
  return sharp({ create: { width: LARGURA, height: ALTURA, channels: 3, background: FUNDO } })
    .composite([...camadas, { input: Buffer.from(svg), left: 0, top: 0 }])
    .jpeg({ quality: 85, chromaSubsampling: '4:4:4' })
    .toBuffer();
}
