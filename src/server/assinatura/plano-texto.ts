import { DIAS_AVISO_REAJUSTE, ofertaVigente, PRECO_MENSAL_CENTAVOS } from '@/config/plano';
import type { Oferta } from '@/config/plano';
import { fimDaPromocao } from '@/domain/assinatura';
import type { SituacaoOperacional, ValorContratado } from '@/domain/assinatura';
import { formatarData, formatarMoeda } from '@/lib/format';

// O que o salão paga, em texto (D-055 RN-19): a mesma frase na tela da assinatura e no admin. Puro e client-safe.

const porMes = (centavos: number): string => `${formatarMoeda(centavos)}/mês`;

export function textoDaOferta(o: Oferta): string {
  return o.mesesPromocao === null
    ? porMes(o.valorCentavos)
    : `${porMes(o.valorCentavos)} por ${o.mesesPromocao} meses, depois ${porMes(PRECO_MENSAL_CENTAVOS)}`;
}

/**
 * Valor do plano para o estado GRAVADO (na suspensão manual, o da assinatura; sem ela, `sem_assinatura`).
 * Datas no fuso do salão; `agora` decide a oferta e se o novo valor já vale.
 */
export function descreverPlano(
  estado: Exclude<SituacaoOperacional, 'manual'>,
  v: ValorContratado | null,
  fuso: string,
  agora: Date,
): string {
  if (v === null || estado === 'sem_assinatura' || estado === 'pendente' || estado === 'encerrada') {
    return textoDaOferta(ofertaVigente(agora));
  }
  const { promocao, reajuste } = v;
  if (promocao === null) return porMes(v.valorCentavos);
  const promocional = porMes(promocao.valorCentavos);
  if (reajuste !== null) {
    const vigente = agora.getTime() >= reajuste.em.getTime();
    if (vigente && v.valorCentavos === reajuste.valorCentavos) return porMes(v.valorCentavos);
    if (estado === 'cancelada') return promocional;
    return vigente
      ? `${promocional}. O novo valor, de ${porMes(reajuste.valorCentavos)}, vale nas próximas cobranças.`
      : `${promocional}. A partir de ${formatarData(reajuste.em, fuso)}, passa a ${porMes(reajuste.valorCentavos)}.`;
  }
  // Sem aumento previsto (cancelada, ou preço atual que não passa do promocional).
  if (estado === 'cancelada' || PRECO_MENSAL_CENTAVOS <= promocao.valorCentavos) return promocional;
  if (v.testeFimEm === null) return textoDaOferta({ valorCentavos: promocao.valorCentavos, mesesPromocao: promocao.meses });
  const fim = fimDaPromocao(v.testeFimEm, promocao.meses);
  // A promoção acabou sem aviso (ex.: ficou suspensa): "até {fim}" seria falso.
  return agora.getTime() < fim.getTime()
    ? `${promocional} até ${formatarData(fim, fuso)}, depois ${porMes(PRECO_MENSAL_CENTAVOS)}`
    : `${promocional}. Quando for mudar para ${porMes(PRECO_MENSAL_CENTAVOS)}, avisaremos com ${DIAS_AVISO_REAJUSTE} dias de antecedência.`;
}
