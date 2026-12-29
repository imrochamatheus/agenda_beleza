// Remarcar a VISITA INTEIRA pelo link da pessoa (D-058): todos os itens não cancelados mudam juntos, uma
// revisão, uma mensagem e uma linha em `reserva_remarcacao_cliente`, numa só transação READ COMMITTED. Irmã de
// `remarcar.ts` (equipe, um item), que não muda. ORDEM DE TRAVAS (canônica, repos/servico.ts): salão FOR SHARE →
// profissionais {atuais, pedidos} FOR NO KEY UPDATE em ordem de id → serviços de TODOS os itens FOR SHARE →
// cliente FOR KEY SHARE → reserva FOR UPDATE → itens → remarcação → mensagem. A revalidação vem sempre ANTES de
// `moverItens` (dba.md 3.1: marcar status não trava o profissional). Nunca é encaixe. 23P01 traduzido fora.
import { politicaDeOperacao } from '@/server/assinatura/politica-operacao';
import { consultarDisponibilidadePorServico, horarioOferecido } from '@/server/disponibilidade/servico';
import { enfileirarMensagens } from '@/server/mensagens/enfileirar';
import type { ResultadoRegistro } from '@/server/mensagens/tipos';
import { enfileirarAviso } from '@/server/remarcacao-publica/fila';
import { avaliarSituacao, itensDaVisita } from '@/server/remarcacao-publica/situacao';
import type { Causa } from '@/server/remarcacao-publica/tipos';
import { repos } from '@/server/repos';
import { ehUuid } from '@/server/repos/ids';
import type { ItemDaVisita } from '@/server/repos/remarcacao-cliente';
import type { DestinoDoItem } from '@/server/repos/reserva-alteracao';
import { chaveVinculo } from '@/server/repos/servico';
import { emTransacao } from '@/server/repos/transacao';
import { partesLocais } from '@/server/tempo/fuso';
import type { SistemaContext } from '@/server/tenant/context';

import { DesfazerAlteracao, fecharAlteracao, registrarEvento, sair } from './alteracao-comum';
import { ehConflitoDeSobreposicao } from './erros-banco';
import { conferirItens } from './itens';
import type { DependenciasAlteracao } from './tipos-alteracao';

export type PedidoDeItem = { itemId: string; profissionalId: string; inicio: Date };
export type EntradaRemarcarVisita = { reservaId: string; revisaoVista: number; itens: readonly PedidoDeItem[] };

export type ResultadoRemarcarVisita =
  | { resultado: 'remarcada'; remarcacaoId: string; revisao: number }
  /** A reserva já está como pedido, com revisão mais nova (duplo envio): sucesso sem gravar. */
  | { resultado: 'repetida' }
  /** Mudou depois que a página abriu, ou o pedido não corresponde à visita. */
  | { resultado: 'mudou' }
  | { resultado: 'sem_mudanca' }
  | { resultado: 'invalido' }
  | { resultado: 'so_consulta'; causa: Causa }
  | { resultado: 'horario_indisponivel'; causa: 'revalidacao' | 'entre_itens' | 'oferta' | '23P01' };

export type DependenciasRemarcarVisita = DependenciasAlteracao & {
  /** SÓ TESTE: depois da revalidação e antes de gravar. */
  aposRevalidar?: () => Promise<void>;
};

type Saida = Exclude<ResultadoRemarcarVisita, { resultado: 'remarcada' }>;
type Ok = { resultado: 'remarcada'; remarcacaoId: string; revisao: number; registros: ResultadoRegistro[] };

const MIN_MS = 60_000;

/** Ids em minúsculas; null se algo é malformado ou repetido. */
function lerPedido(itens: readonly PedidoDeItem[]): Map<string, PedidoDeItem> | null {
  const m = new Map<string, PedidoDeItem>();
  for (const i of itens) {
    if (!ehUuid(i.itemId) || !ehUuid(i.profissionalId) || !(i.inicio instanceof Date) || Number.isNaN(i.inicio.getTime())) return null;
    const itemId = i.itemId.toLowerCase();
    if (m.has(itemId)) return null;
    m.set(itemId, { itemId, profissionalId: i.profissionalId.toLowerCase(), inicio: i.inicio });
  }
  return m.size === 0 ? null : m;
}

const mesmoConjunto = (atuais: readonly ItemDaVisita[], pedido: ReadonlyMap<string, PedidoDeItem>): boolean =>
  atuais.length === pedido.size && atuais.every((i) => pedido.has(i.id));

const igualAoAtual = (atuais: readonly ItemDaVisita[], pedido: ReadonlyMap<string, PedidoDeItem>): boolean =>
  mesmoConjunto(atuais, pedido) &&
  atuais.every((i) => {
    const p = pedido.get(i.id)!;
    return p.profissionalId === i.profissionalId && p.inicio.getTime() === i.inicio.getTime();
  });

export async function remarcarVisita(
  ctx: SistemaContext,
  e: EntradaRemarcarVisita,
  agora: Date,
  deps: DependenciasRemarcarVisita = {},
): Promise<ResultadoRemarcarVisita> {
  const concluir = (r: ResultadoRemarcarVisita): ResultadoRemarcarVisita => {
    registrarEvento({ operacao: 'remarcar_visita', salaoId: ctx.salaoId, reservaId: e.reservaId, resultado: r.resultado, ...('causa' in r && { causa: r.causa }) });
    return r;
  };

  const previa = await repos().remarcacoesCliente.lerEstado(ctx, e.reservaId, agora);
  if (previa === null) return concluir({ resultado: 'invalido' });
  // Política negada não encerra: `invalido` e o duplo envio têm precedência (decididos sob as travas).
  const { permitido: podeAgendar } = await (deps.politica ?? politicaDeOperacao)(ctx, 'agendar', agora);
  const pedido = lerPedido(e.itens);
  if (pedido === null) {
    return concluir({ resultado: avaliarSituacao(previa, { agora, podeAgendar }).situacao === 'invalido' ? 'invalido' : 'mudou' });
  }
  const daPrevia = itensDaVisita(previa.itens);

  let saida: Saida | Ok;
  try {
    saida = await emTransacao(async (r) => {
      const { intervaloMin, fuso } = await r.saloes.travarParaLeitura(ctx);
      const travados = await r.profissionais.travarVariosParaReserva(ctx, [
        ...daPrevia.map((i) => i.profissionalId),
        ...[...pedido.values()].map((p) => p.profissionalId),
      ]);
      // Os serviços de TODOS os itens: o segundo UPDATE reconfere as quatro FKs (dba.md 3.1).
      const servicos = await r.servicos.travarParaItens(
        ctx,
        daPrevia.map((i) => i.servicoId),
        daPrevia.flatMap((i) => (pedido.has(i.id) ? [{ servicoId: i.servicoId, profissionalId: pedido.get(i.id)!.profissionalId }] : [])),
      );
      await deps.aposTravas?.();
      await r.reservasAlteracao.travarCliente(ctx, previa.clienteId);
      const travada = await r.reservasAlteracao.travarParaAlterar(ctx, previa.reservaId);

      const estado = await r.remarcacoesCliente.lerEstado(ctx, previa.reservaId, agora);
      const s = avaliarSituacao(estado, { agora, podeAgendar });
      if (estado === null || s.situacao === 'invalido') return sair<Saida>({ resultado: 'invalido' });
      const atuais = itensDaVisita(estado.itens);
      const igual = igualAoAtual(atuais, pedido);
      // Antes do prazo e do limite: o duplo envio da última remarcação do dia ainda é sucesso (RN-16).
      if (estado.revisao !== e.revisaoVista) return sair<Saida>({ resultado: igual ? 'repetida' : 'mudou' });
      if (s.situacao === 'so_consulta') return sair<Saida>({ resultado: 'so_consulta', causa: s.causa });
      if (!mesmoConjunto(atuais, pedido) || !atuais.every((i) => travados.has(i.profissionalId))) return sair<Saida>({ resultado: 'mudou' });
      if (igual) return sair<Saida>({ resultado: 'sem_mudanca' });

      const ofertado = atuais.every((i) => {
        const alvo = pedido.get(i.id)!.profissionalId;
        return (
          travados.get(alvo)?.ativo === true &&
          servicos.some((x) => x.id === i.servicoId && x.ativo) &&
          servicos.vinculados.has(chaveVinculo(i.servicoId, alvo))
        );
      });
      if (!ofertado) return sair<Saida>({ resultado: 'horario_indisponivel', causa: 'oferta' });

      const destinos: DestinoDoItem[] = atuais.map((i) => {
        const p = pedido.get(i.id)!;
        const fim = new Date(p.inicio.getTime() + i.duracaoMin * MIN_MS);
        return { itemId: i.id, profissionalId: p.profissionalId, inicio: p.inicio, fim, ocupadoAte: new Date(fim.getTime() + intervaloMin * MIN_MS) };
      });
      // Antes de qualquer UPDATE: a exclusion entre itens da mesma reserva nunca pode ser a primeira a acusar.
      if (!conferirItens(destinos.map((d) => ({ ...d, status: 'confirmado' as const })), fuso).ok) {
        return sair<Saida>({ resultado: 'horario_indisponivel', causa: 'entre_itens' });
      }

      const data = partesLocais(destinos[0].inicio, fuso).data;
      const livre = await consultarDisponibilidadePorServico(
        ctx,
        {
          servicoIds: atuais.map((i) => i.servicoId),
          de: data,
          ate: data,
          agora,
          escolhidos: atuais.map((i, k) => ({ servicoId: i.servicoId, profissionalId: destinos[k].profissionalId, inicio: destinos[k].inicio })),
          profissionalPorServico: Object.fromEntries(atuais.map((i, k) => [i.servicoId, destinos[k].profissionalId])),
          ignorarReservaId: estado.reservaId,
          duracaoMinPorServico: Object.fromEntries(atuais.map((i) => [i.servicoId, i.duracaoMin])),
        },
        r.disponibilidade,
      );
      if (livre.resultado !== 'ok' || !livre.servicos.every((x, k) => horarioOferecido(x, destinos[k].profissionalId, destinos[k].inicio))) {
        return sair<Saida>({ resultado: 'horario_indisponivel', causa: 'revalidacao' });
      }
      await deps.aposRevalidar?.();

      const revisao = travada.revisao + 1;
      await r.reservasAlteracao.moverItens(ctx, travada.id, destinos, { revisao, agora });
      const { id: remarcacaoId } = await r.remarcacoesCliente.registrar(ctx, {
        reservaId: travada.id,
        revisao,
        antes: atuais.map((i) => ({ itemId: i.id, servicoId: i.servicoId, profissionalId: i.profissionalId, inicio: i.inicio, fim: i.fim })),
        depois: atuais.map((i, k) => ({ itemId: i.id, servicoId: i.servicoId, profissionalId: destinos[k].profissionalId, inicio: destinos[k].inicio, fim: destinos[k].fim })),
        agora,
      });
      const { registros } = await fecharAlteracao(ctx, r, travada, { revisao, eventos: [{ tipo: 'remarcacao', reservaItemId: null }], agora });
      return { resultado: 'remarcada' as const, remarcacaoId, revisao, registros };
    });
  } catch (err) {
    if (err instanceof DesfazerAlteracao) saida = err.saida as Saida;
    else if (ehConflitoDeSobreposicao(err)) saida = { resultado: 'horario_indisponivel', causa: '23P01' };
    else throw err;
  }

  if (saida.resultado !== 'remarcada') return concluir(saida);
  // Depois do commit: nem a mensagem nem o e-mail desfazem a remarcação.
  await enfileirarMensagens(saida.registros, { enfileirar: deps.enfileirar });
  await enfileirarAviso({ salaoId: ctx.salaoId, remarcacaoId: saida.remarcacaoId }, deps.enfileirar);
  return concluir({ resultado: 'remarcada', remarcacaoId: saida.remarcacaoId, revisao: saida.revisao });
}
