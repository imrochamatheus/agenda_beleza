// Régua da semana da remarcação (D-058): a do fluxo público, com textos próprios e links sem `s`.
import type { FaixaDeDiasProps } from '@/components/ui/FaixaDeDias';
import { hrefDaSemana, hrefDoDia } from '@/server/remarcacao-publica/passos';
import { TEXTOS_REMARCACAO as T } from '@/server/remarcacao-publica/tipos';
import type { FaixaDaSemana } from '@/server/reserva-publica/tipos';

import { propsDaFaixa } from '../../_componentes/faixa';

export function propsDaReguaDeRemarcar(base: string, faixa: FaixaDaSemana, servicos: number): FaixaDeDiasProps {
  const p = propsDaFaixa(base, [], faixa);
  return {
    ...p,
    titulo: T.escolhaODia,
    dias: p.dias.map((d) => ({ ...d, href: d.href === null ? null : hrefDoDia(base, d.chave) })),
    anterior: p.anterior && { ...p.anterior, href: hrefDaSemana(base, faixa.anterior!) },
    proxima: p.proxima && { ...p.proxima, href: hrefDaSemana(base, faixa.proxima!) },
    apoio: servicos > 1 ? T.apoioVarios : T.apoioUm,
  };
}

/** Estado vazio do bloco de horários enquanto nenhum dia foi escolhido (web-design §4.1, §5). */
export function vazioSemDia(faixa: FaixaDaSemana, servicos: readonly string[]): { titulo: string; texto: string } {
  if (faixa.dias.some((d) => d.temHorarios)) {
    return { titulo: T.semDiaTitulo, texto: servicos.length > 1 ? T.semDiaVarios(servicos[0]) : T.semDiaUm };
  }
  const texto = faixa.proxima !== null ? T.semanaVaziaComProxima : faixa.anterior !== null ? T.semanaVaziaUltima : T.semanaVaziaUnica;
  return { titulo: T.semanaVaziaTitulo, texto };
}
