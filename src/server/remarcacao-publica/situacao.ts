// Situação de uma visita para o link de remarcação (D-058 RN-5, RN-6, RN-17). Pura: usada pela página, pelo
// envio (de novo, sob as travas) e pelo gerador do link, para nunca haver uma segunda regra.
import { ANTECEDENCIA_REMARCACAO_MS, LIMITE_REMARCACOES_POR_DIA } from '@/config/remarcacao';
import type { EstadoDaVisita, ItemDaVisita } from '@/server/repos/remarcacao-cliente';
import { compararDatas, partesLocais } from '@/server/tempo/fuso';

import type { Causa } from './tipos';

export type Situacao = { situacao: 'invalido' } | { situacao: 'so_consulta'; causa: Causa } | { situacao: 'alteravel' };

/** Itens não cancelados, por (inicio, id): a visita (RN-4). */
export const itensDaVisita = (itens: readonly ItemDaVisita[]): ItemDaVisita[] => itens.filter((i) => i.status !== 'cancelado');

/** Remarcações pelo link no dia civil de `agora`, no fuso do salão. */
export function remarcacoesDeHoje(e: Pick<EstadoDaVisita, 'remarcacoesRecentes' | 'fuso'>, agora: Date): number {
  const hoje = partesLocais(agora, e.fuso).data;
  return e.remarcacoesRecentes.filter((d) => compararDatas(partesLocais(d, e.fuso).data, hoje) === 0).length;
}

export function avaliarSituacao(e: EstadoDaVisita | null, d: { agora: Date; podeAgendar: boolean }): Situacao {
  if (e === null || e.clienteAnonimizada || e.status !== 'confirmado') return { situacao: 'invalido' };
  const itens = itensDaVisita(e.itens);
  if (itens.length === 0) return { situacao: 'invalido' };
  const inicio = Math.min(...itens.map((i) => i.inicio.getTime()));
  const agora = d.agora.getTime();
  if (agora >= inicio) return { situacao: 'invalido' };

  const soConsulta = (causa: Causa): Situacao => ({ situacao: 'so_consulta', causa });
  if (agora > inicio - ANTECEDENCIA_REMARCACAO_MS) return soConsulta('prazo');
  if (itens.some((i) => i.status !== 'confirmado')) return soConsulta('status_dos_itens');
  if (!d.podeAgendar) return soConsulta('salao');
  if (itens.some((i) => !i.servicoAtivo || !i.profissionalAtivo || !i.vinculado)) return soConsulta('oferta');
  if (remarcacoesDeHoje(e, d.agora) >= LIMITE_REMARCACOES_POR_DIA) return soConsulta('limite_diario');
  return { situacao: 'alteravel' };
}
