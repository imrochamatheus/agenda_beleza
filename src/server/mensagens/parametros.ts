import { formatarData, formatarHora } from '@/lib/format';
import type { ContextoDeEnvio } from '@/server/repos/tipos';

// Conteúdo das mensagens (D-024 §3.3; D-050 §3.7; D-056 §3 e §4). Puro: o fuso é o do salão no momento do
// envio e os itens são os lidos no envio (nomes atuais de serviço e profissional). Os e-mails (`emails.ts`)
// usam a mesma seleção e o mesmo formato de item.

export type ItemDosParametros = Pick<
  ContextoDeEnvio['itens'][number],
  'inicio' | 'status' | 'revisao' | 'servicoNome' | 'profissionalNome'
>;

export type TipoComItens = 'lembrete' | 'remarcacao' | 'cancelamento';

export type DadosDeParametros = {
  salaoNome: string;
  fuso: string;
  itens: readonly ItemDosParametros[];
  contato: string;
};

/** Sem quebra de linha, tabulação nem outro controle: o WhatsApp e o assunto do e-mail não aceitam. */
export const umaLinha = (texto: string): string => texto.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ');

/**
 * Itens de que a mensagem fala, por início (estável: o repositório já entrega por (inicio, id)):
 * - `lembrete` (D-056 RN-11): os `confirmado`;
 * - `remarcacao`: os `confirmado` com a revisão da mensagem;
 * - `cancelamento`: os `cancelado` com a revisão da mensagem ("cancelar todos" cita todos juntos).
 * Seleção vazia → RangeError (não acontece depois de `conferirVigencia`).
 */
export function selecionarItens(
  tipo: TipoComItens,
  itens: readonly ItemDosParametros[],
  revisao: number,
): ItemDosParametros[] {
  const status = tipo === 'cancelamento' ? 'cancelado' : 'confirmado';
  const alvo = itens
    .filter((i) => i.status === status && (tipo === 'lembrete' || i.revisao === revisao))
    .sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
  if (alvo.length === 0) {
    throw new RangeError(`mensagem de ${tipo} sem itens`);
  }
  return alvo;
}

/** "09:00 Escova com Ana" */
export const linhaDoItem = (i: ItemDosParametros, fuso: string): string =>
  umaLinha(`${formatarHora(i.inicio, fuso)} ${i.servicoNome} com ${i.profissionalNome}`);

/**
 * Parâmetros do modelo `lembrete`, na ordem de `ORDEM_PARAMETROS` (integrations/whatsapp/mapeamento.ts).
 * `data` é a do primeiro item: a reserva tem data local única (D-050 RN-8).
 */
export function montarParametros(d: DadosDeParametros): Record<string, string> {
  const itens = selecionarItens('lembrete', d.itens, 0);
  return {
    salao: umaLinha(d.salaoNome),
    data: formatarData(itens[0].inicio, d.fuso),
    itens: itens.map((i) => linhaDoItem(i, d.fuso)).join('; '),
    contato: d.contato,
  };
}
