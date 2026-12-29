// Fonte única do plano (RN-21). Sem imports: usável em componente cliente (E9.1).

/** Preço mensal da assinatura fora da promoção, em centavos de BRL (R$ 39,99). */
export const PRECO_MENSAL_CENTAVOS = 3999;

/** Duração do período de teste, em dias. */
export const DIAS_TESTE = 30;

/** Carência após a primeira falha de cobrança (e após o fim do teste sem pagamento), em dias (D-037). */
export const DIAS_CARENCIA = 3;

/** Promoção de inauguração, só exibida na página inicial: a cobrança ainda usa PRECO_MENSAL_CENTAVOS (D-053). */
export const PROMOCAO = { precoMensalCentavos: 1999, meses: 12, ultimoDia: '2027-02-28' } as const;

/** Vale até o fim do último dia em Brasília (UTC-3). */
export function promocaoVigente(agora: Date): boolean {
  return agora.getTime() <= Date.parse(`${PROMOCAO.ultimoDia}T23:59:59.999-03:00`);
}
