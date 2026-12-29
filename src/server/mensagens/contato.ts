import { formatarTelefone } from '@/lib/format';

// Contato do salão que vai em toda mensagem (D-056 C-5, C-6, E-4). Puro.

export type DadosDeContato = {
  salaoWhatsapp: string | null;
  salaoTelefone: string | null;
  slugAtual: string | null;
  appUrl: string;
  /** Link de remarcação já conferido por `linkUtilizavel`, ou null. */
  link: string | null;
};

/** Só um endereço http(s) sem espaço nem quebra de linha vai para a mensagem; o resto conta como "sem link". */
export function linkUtilizavel(link: unknown): string | null {
  if (typeof link !== 'string' || /\s/.test(link)) return null;
  try {
    return ['http:', 'https:'].includes(new URL(link).protocol) ? link : null;
  } catch {
    return null;
  }
}

/** WhatsApp do salão, senão o telefone; com link, `<número> ou mude pelo link <link>`. Sem número: o link, senão a página do salão. */
export function montarContato(d: DadosDeContato): string {
  const numero = d.salaoWhatsapp ?? d.salaoTelefone;
  if (numero !== null) {
    const formatado = formatarTelefone(numero);
    return d.link === null ? formatado : `${formatado} ou mude pelo link ${d.link}`;
  }
  if (d.link !== null) return d.link;
  const base = d.appUrl.replace(/\/+$/, '');
  return d.slugAtual === null ? base : `${base}/${d.slugAtual}`;
}
