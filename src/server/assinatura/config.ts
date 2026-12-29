// Parâmetros do job de prazos (D-037 §3.2). Sem variável de ambiente.
export const LOTE_PRAZOS = 100;
export const MAX_LOTES_POR_EXECUCAO = 20;

// Parâmetros do job do reajuste (D-055): cada item chama um provedor, então o lote seguinte só é lido depois.
export const LOTE_REAJUSTE = 100;
export const MAX_LOTES_REAJUSTE = 20;
