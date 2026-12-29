// Fonte única do plano (RN-21). Sem imports: usável em componente cliente (E9.1).

/** Preço mensal da assinatura fora da promoção, em centavos de BRL (R$ 39,99). */
export const PRECO_MENSAL_CENTAVOS = 3999;

/** Duração do período de teste, em dias. */
export const DIAS_TESTE = 30;

/** Carência após a primeira falha de cobrança (e após o fim do teste sem pagamento), em dias (D-037). */
export const DIAS_CARENCIA = 3;

/** Promoção de inauguração: vale para o checkout criado até `ultimoDia`; depois dos `meses`, PRECO_MENSAL_CENTAVOS (D-055). */
export const PROMOCAO = { precoMensalCentavos: 1999, meses: 12, ultimoDia: '2027-02-28' } as const;

/** Vale até o fim do último dia em Brasília: -03:00 literal, sem horário de verão desde 2019 (e já encerrado em 28/02). */
export function promocaoVigente(agora: Date): boolean {
  return agora.getTime() <= Date.parse(`${PROMOCAO.ultimoDia}T23:59:59.999-03:00`);
}

/** Antecedência mínima entre o aviso do reajuste e a vigência do valor novo, em dias (D-055). */
export const DIAS_AVISO_REAJUSTE = 30;

/** Valor cobrado por mês e por quantos meses vale (`null` = sem promoção). */
export type Oferta = { valorCentavos: number; mesesPromocao: number | null };

/** Oferta de quem cria o checkout em `agora` (D-055 RN-2, RN-3). */
export function ofertaVigente(agora: Date): Oferta {
  return promocaoVigente(agora)
    ? { valorCentavos: PROMOCAO.precoMensalCentavos, mesesPromocao: PROMOCAO.meses }
    : { valorCentavos: PRECO_MENSAL_CENTAVOS, mesesPromocao: null };
}
