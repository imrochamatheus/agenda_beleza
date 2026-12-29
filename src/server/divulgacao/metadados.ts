// Título, descrição, Open Graph e cartão do Twitter/X da página do salão (D-052 RN-2, RN-4, RN-6..RN-9). Puro.
import type { Metadata } from 'next';

import { siteConfig } from '@/lib/site';
import type { EnderecoPublico } from '@/server/repos/publico';

export const LIMITE_TITULO = 70;
export const LIMITE_DESCRICAO = 160;
export const DIMENSOES_PREVIA = { largura: 1200, altura: 630 } as const;

export type DadosDeDivulgacao = {
  nome: string;
  descricao: string | null;
  endereco: EnderecoPublico | null;
  /** Decisão única `agendamentoDisponivel`. */
  disponivel: boolean;
};

/** Com a cidade quando cabe em 70 caracteres; o nome nunca é cortado. */
export function tituloDaPagina(d: DadosDeDivulgacao): string {
  const sufixo = d.disponivel ? ' · Agende online' : '';
  if (d.endereco !== null) {
    const completo = `${d.nome} em ${d.endereco.cidade}/${d.endereco.uf}${sufixo}`;
    if ([...completo].length <= LIMITE_TITULO) return completo;
  }
  return `${d.nome}${sufixo}`;
}

/** Até 160 unidades UTF-16 com o "…", em fim de palavra, sem partir grafema (emoji composto). */
function cortar(texto: string): string {
  if (texto.length <= LIMITE_DESCRICAO) return texto;
  let corte = '';
  for (const { segment } of new Intl.Segmenter('pt-BR', { granularity: 'grapheme' }).segment(texto)) {
    if (corte.length + segment.length > LIMITE_DESCRICAO - 1) break;
    corte += segment;
  }
  const espaco = corte.lastIndexOf(' ');
  if (texto[corte.length] !== ' ' && espaco > 0) corte = corte.slice(0, espaco);
  return `${corte.trimEnd()}…`;
}

export function descricaoDaPagina(d: DadosDeDivulgacao): string {
  const propria = d.descricao?.replace(/\s+/gu, ' ').trim();
  if (propria) return cortar(propria);
  const local = d.endereco === null ? '' : `, ${d.endereco.bairro}, ${d.endereco.cidade}/${d.endereco.uf}`;
  return cortar(d.disponivel ? `Agende seu horário online: ${d.nome}${local}.` : `Conheça ${d.nome}${local}.`);
}

/** `urls` já absolutas (`urlAbsoluta`): canonical da página, sem query, e a imagem de prévia. */
export function metadadosDoSalao(d: DadosDeDivulgacao, urls: { pagina: string; imagem: string }): Metadata {
  const title = tituloDaPagina(d);
  const description = descricaoDaPagina(d);
  const imagem = {
    url: urls.imagem,
    width: DIMENSOES_PREVIA.largura,
    height: DIMENSOES_PREVIA.altura,
    type: 'image/jpeg',
    alt: `Prévia da página de ${d.nome} · ${siteConfig.name}`,
  };
  return {
    title,
    description,
    alternates: { canonical: urls.pagina },
    openGraph: { type: 'website', locale: 'pt_BR', siteName: siteConfig.name, url: urls.pagina, title, description, images: [imagem] },
    twitter: { card: 'summary_large_image', title, description, images: [{ url: urls.imagem, alt: imagem.alt }] },
    ...(d.disponivel ? {} : { robots: { index: false, follow: true } }),
  };
}
