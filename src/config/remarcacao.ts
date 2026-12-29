// Remarcação pelo link (D-058 RN-6, RN-17). Fonte única dos dois limites; sem imports: usável no cliente.

/** Horas de antecedência, em relação ao início da visita, até as quais a pessoa remarca sozinha. */
export const ANTECEDENCIA_REMARCACAO_HORAS = 2;
export const ANTECEDENCIA_REMARCACAO_MS = ANTECEDENCIA_REMARCACAO_HORAS * 60 * 60_000;

/** Remarcações gravadas pelo link, por reserva e por dia civil do salão. */
export const LIMITE_REMARCACOES_POR_DIA = 5;
