// JSON-LD `BeautySalon` da página pública (D-052 RN-15..RN-18). Puro; só dados que a página exibe. Campo não
// informado é omitido. As horas do funcionamento são locais do salão, sem conversão de fuso.
import { formatarCep, formatarMinutosDoDia } from '@/lib/format';
import type { AvaliacoesPublicas } from '@/server/avaliacoes/tipos';
import type { FotoPublica } from '@/server/fotos/tipos';
import type { EnderecoPublico, PerfilPublico } from '@/server/repos/publico';
import { COMODIDADES, MEIOS_PAGAMENTO } from '@/server/salao/perfil-tipos';
import { ORDEM_EXIBICAO_DIAS } from '@/server/semana/tipos';
import type { SemanaHoraria } from '@/server/semana/tipos';

/** Índice = dia da semana (0 = domingo). */
const DIAS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

/** Endereço do perfil no Instagram, o mesmo que a página exibe. */
export const urlDoInstagram = (usuario: string): string => `https://www.instagram.com/${encodeURIComponent(usuario)}`;

function endereco(e: EnderecoPublico) {
  return {
    '@type': 'PostalAddress',
    streetAddress: `${e.logradouro}, ${e.numero}${e.complemento ? `, ${e.complemento}` : ''} - ${e.bairro}`,
    addressLocality: e.cidade,
    addressRegion: e.uf,
    postalCode: formatarCep(e.cep),
    addressCountry: 'BR',
  };
}

function funcionamento(semana: SemanaHoraria) {
  return ORDEM_EXIBICAO_DIAS.flatMap((dia) => {
    const item = (opens: string, closes: string) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: `https://schema.org/${DIAS[dia]}`,
      opens,
      closes,
    });
    const { intervalos } = semana[dia];
    // Dia informado sem intervalo = fechado; 24:00 não existe no formato e vira 23:59.
    if (intervalos.length === 0) return [item('00:00', '00:00')];
    return intervalos.map((i) => item(formatarMinutosDoDia(i.inicioMin), i.fimMin === 1440 ? '23:59' : formatarMinutosDoDia(i.fimMin)));
  });
}

export type EntradaJsonLd = {
  /** Canonical absoluto da página. */
  url: string;
  perfil: PerfilPublico;
  fotos: readonly FotoPublica[];
  avaliacoes: Pick<AvaliacoesPublicas, 'total' | 'media'>;
};

export function montarJsonLd({ url, perfil: p, fotos, avaliacoes }: EntradaJsonLd): Record<string, unknown> {
  const meios = MEIOS_PAGAMENTO.filter((m) => p.meiosPagamento.includes(m.chave));
  const comodidades = COMODIDADES.filter((c) => p.comodidades.includes(c.chave));
  return {
    '@context': 'https://schema.org',
    '@type': 'BeautySalon',
    '@id': url,
    name: p.nome,
    url,
    ...(p.descricao ? { description: p.descricao } : {}),
    // Relativa à origem do canonical; a URL já absoluta do S3/CDN é preservada.
    ...(fotos.length > 0 ? { image: fotos.map((f) => new URL(f.url, url).toString()) } : {}),
    ...(p.telefoneE164 ? { telephone: p.telefoneE164 } : {}),
    ...(p.endereco ? { address: endereco(p.endereco) } : {}),
    ...(p.instagram ? { sameAs: [urlDoInstagram(p.instagram)] } : {}),
    ...(meios.length > 0 ? { paymentAccepted: meios.map((m) => m.rotulo).join(', ') } : {}),
    ...(comodidades.length > 0
      ? { amenityFeature: comodidades.map((c) => ({ '@type': 'LocationFeatureSpecification', name: c.rotulo, value: true })) }
      : {}),
    ...(p.funcionamento ? { openingHoursSpecification: funcionamento(p.funcionamento) } : {}),
    ...(avaliacoes.total > 0 && avaliacoes.media !== null
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: avaliacoes.media,
            reviewCount: avaliacoes.total,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };
}

/** Texto para `<script type="application/ld+json">`: sem `<`, nada fecha o script (RN-18); `JSON.parse` devolve o original. */
export function serializarJsonLd(o: Record<string, unknown>): string {
  return JSON.stringify(o).replace(/</g, '\\u003c');
}
