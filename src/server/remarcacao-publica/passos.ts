// Parâmetros e links da remarcação pelo link (D-058 design §3.4). Puro. Os passos são os do fluxo público
// (`lerPasso`), com os serviços fixados pela reserva: `s`, `aviso` e `alterar=servicos` da URL são ignorados, e
// nenhum link desta página leva `s`. Todos terminam na âncora do bloco de remarcar.
import type { ItemDaVisita } from '@/server/repos/remarcacao-cliente';
import type { AjusteDaConsulta } from '@/server/disponibilidade/tipos';
import { chaveDeData, lerData, lerItem, lerPasso, montarHref } from '@/server/reserva-publica/passos';
import type { ItemDaUrl, Janela, ParametrosBrutos, PassoLido } from '@/server/reserva-publica/passos';
import { ehUuid } from '@/server/repos/ids';
import { compararDatas, partesLocais, somarDias } from '@/server/tempo/fuso';
import type { DataCivil } from '@/server/tempo/fuso';

import type { ConsultaRemarcacao } from './tipos';

/** `id` do `h2` do bloco de remarcar. */
export const ANCORA_REMARCAR = 'remarcar';
const LIMITE_ITENS = 10;

/** Data civil da visita, no fuso do salão. */
export const dataDaVisita = (visita: readonly ItemDaVisita[], fuso: string): DataCivil => partesLocais(visita[0].inicio, fuso).data;

/** O que a consulta de horários troca: os itens da própria reserva não ocupam e a duração é a gravada. */
export const ajusteDaVisita = (reservaId: string, visita: readonly ItemDaVisita[]): AjusteDaConsulta => ({
  ignorarReservaId: reservaId,
  duracaoMinPorServico: Object.fromEntries(visita.map((i) => [i.servicoId, i.duracaoMin])),
});

/** Passo do fluxo público para esta visita (não cancelados, por início). Sem `de`, abre na semana dela. */
export function lerPassoDaVisita(params: ParametrosBrutos, visita: readonly ItemDaVisita[], fuso: string, janela: Janela): PassoLido {
  const daVisita = dataDaVisita(visita, fuso);
  const dentro = compararDatas(daVisita, somarDias(janela.hoje, janela.janelaDias)) <= 0;
  const padrao = dentro ? chaveDeData(daVisita) : undefined;
  return lerPasso(
    {
      ...params,
      s: visita.map((i) => i.servicoId),
      aviso: undefined,
      alterar: params.alterar === 'servicos' ? undefined : params.alterar,
      de: lerData(params.de) === null ? padrao : params.de,
    },
    janela,
  );
}

export type PedidoLido = { revisao: number; itens: { itemId: string; item: ItemDaUrl }[] };

/** Campos `revisao`, `i<k>` e `h<k>` do envio, contíguos a partir de 0; null se algo é malformado. */
export function lerPedidoDoEnvio(params: ParametrosBrutos): PedidoLido | null {
  const revisao = params.revisao;
  if (typeof revisao !== 'string' || !/^(0|[1-9]\d{0,8})$/.test(revisao)) return null;
  const itens: PedidoLido['itens'] = [];
  for (let k = 0; k < LIMITE_ITENS && (params[`i${k}`] !== undefined || params[`h${k}`] !== undefined); k++) {
    const itemId = params[`i${k}`];
    const item = lerItem(params[`h${k}`]);
    if (typeof itemId !== 'string' || !ehUuid(itemId) || item === null) return null;
    itens.push({ itemId: itemId.toLowerCase(), item });
  }
  return itens.length === 0 ? null : { revisao: Number(revisao), itens };
}

const ancorar = (href: string): string => `${href}#${ANCORA_REMARCAR}`;

/** Dia da régua: os horários escolhidos caem. */
export const hrefDoDia = (base: string, data: string): string => ancorar(montarHref(base, { data }));
/** Semana da régua, e também "Escolher outro dia" (a semana que contém a data, sem dia marcado). */
export const hrefDaSemana = (base: string, de: string): string => ancorar(montarHref(base, { de }));
export const hrefAlterar = (base: string, q: ConsultaRemarcacao, indice: number): string =>
  ancorar(montarHref(base, { data: q.data, h: q.h, alterar: indice }));
export const hrefFiltro = (base: string, q: ConsultaRemarcacao, filtro: string | null, alterando: number | null): string =>
  ancorar(
    montarHref(base, { data: q.data, h: q.h, ...(filtro !== null && { f: filtro }), ...(alterando !== null && { alterar: alterando }) }),
  );

