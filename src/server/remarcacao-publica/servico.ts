// Página e envio da remarcação pelo link (D-058 design §3.1, §3.5). Sem next/* e sem 'use server'. Ordem das
// conferências, igual no GET e no POST: limite por IP → formato do token → slug → HMAC → reserva. Toda recusa
// de link é `{ tela: 'invalido' }`, sem dizer a causa; os logs levam só o salão e um código.
import { politicaDeOperacao } from '@/server/assinatura/politica-operacao';
import { segredoDeAvaliacao } from '@/server/avaliacoes/config';
import { limitarPorIp } from '@/server/protecao/limite';
import { repos } from '@/server/repos';
import { lerPerfilPublico, listarProfissionaisPublicos, resolverSalaoPorSlug } from '@/server/repos/publico';
import type { EstadoDaVisita } from '@/server/repos/remarcacao-cliente';
import { carregarPasso, lerRegrasDaPagina } from '@/server/reserva-publica/pagina';
import { slugPlausivel } from '@/server/reserva-publica/passos';
import type { ParametrosBrutos } from '@/server/reserva-publica/passos';
import { calcularReescolha } from '@/server/reserva-publica/reescolha';
import { remarcarVisita } from '@/server/reservas/remarcar-visita';
import type { DependenciasRemarcarVisita } from '@/server/reservas/remarcar-visita';
import { contextoDeSistema } from '@/server/tenant/context';
import type { PublicoContext, SistemaContext } from '@/server/tenant/context';
import { NaoEncontrado } from '@/server/tenant/erros';
import { partesLocais } from '@/server/tempo/fuso';

import { ajusteDaVisita, lerPassoDaVisita, lerPedidoDoEnvio } from './passos';
import type { PedidoLido } from './passos';
import { avaliarSituacao, itensDaVisita } from './situacao';
import { conferirTokenRemarcacao, lerTokenRemarcacao } from './token';
import type { VisaoRemarcacao } from './tipos';
import { visaoDoPasso, visaoReescolha, visaoSemMudanca, visaoSoConsulta, visaoSucesso } from './visao';
import type { SalaoNaTela } from './visao';

const ORIGEM = 'remarcacao_publica';
const INVALIDO: VisaoRemarcacao = { tela: 'invalido' };
const LIMITADO: VisaoRemarcacao = { tela: 'limitado' };

export type DependenciasRemarcacao = DependenciasRemarcarVisita & { limitar?: typeof limitarPorIp; segredo?: () => string };

type Acesso = { publico: PublicoContext; sistema: SistemaContext; slugAtual: string; reservaId: string };

async function abrirLink(slug: string, token: string, deps: DependenciasRemarcacao): Promise<Acesso | null> {
  const lido = lerTokenRemarcacao(token);
  if (lido === null || !slugPlausivel(slug)) return null;
  let r: Awaited<ReturnType<typeof resolverSalaoPorSlug>>;
  try {
    r = await resolverSalaoPorSlug(slug);
  } catch (e) {
    if (e instanceof NaoEncontrado) return null;
    throw e;
  }
  const salaoId = r.contexto.salaoId;
  if (!conferirTokenRemarcacao((deps.segredo ?? (() => segredoDeAvaliacao()))(), salaoId, lido)) return null;
  return { publico: r.contexto, sistema: contextoDeSistema(salaoId, ORIGEM), slugAtual: r.slugAtual, reservaId: lido.reservaId };
}

async function lerSalao(ctx: PublicoContext): Promise<SalaoNaTela> {
  const p = await lerPerfilPublico(ctx);
  return { nomeSalao: p.nome, telefone: p.telefoneE164 ?? p.whatsappE164 };
}

/** Estado atual da reserva e a tela do passo pedido em `params`. Não consome cota. */
async function carregarVisao(
  a: Acesso,
  params: ParametrosBrutos,
  agora: Date,
  deps: DependenciasRemarcacao,
  mudou = false,
): Promise<VisaoRemarcacao> {
  const estado = await repos().remarcacoesCliente.lerEstado(a.sistema, a.reservaId, agora);
  if (estado === null) return INVALIDO;
  const { permitido } = await (deps.politica ?? politicaDeOperacao)(a.sistema, 'agendar', agora);
  const s = avaliarSituacao(estado, { agora, podeAgendar: permitido });
  if (s.situacao === 'invalido') return INVALIDO;
  const salao = await lerSalao(a.publico);
  if (s.situacao === 'so_consulta') return visaoSoConsulta(estado, salao, s.causa, mudou);

  const visita = itensDaVisita(estado.itens);
  const regras = await lerRegrasDaPagina(a.publico, agora);
  const equipe = await listarProfissionaisPublicos(a.publico);
  const passo = await carregarPasso(a.publico, lerPassoDaVisita(params, visita, estado.fuso, regras), {
    servicos: visita.map((i) => ({ id: i.servicoId, nome: i.servicoNome, precoCentavos: i.precoCentavos, duracaoMin: i.duracaoMin })),
    equipe,
    regras,
    agora,
    ajuste: ajusteDaVisita(estado.reservaId, visita),
  });
  return visaoDoPasso(estado, salao, passo, mudou);
}

export type EntradaDaPagina = { slug: string; token: string; params: ParametrosBrutos; ip: string };
/** `slug` é o atual do salão quando o link vale; a página monta com ele os links e os campos ocultos. */
export type PaginaRemarcacao = { visao: VisaoRemarcacao; slug: string; token: string };

/** GET: nenhuma escrita além da contagem do limite; nunca lança por link ruim. */
export async function abrirRemarcacao(e: EntradaDaPagina, agora: Date, deps: DependenciasRemarcacao = {}): Promise<PaginaRemarcacao> {
  const limite = await (deps.limitar ?? limitarPorIp)(e.ip, 'disponibilidade', agora);
  if (!limite.permitido) {
    // O envio sem JavaScript refaz este GET: os campos continuam servindo à resposta da ação.
    const plausivel = lerTokenRemarcacao(e.token) !== null && slugPlausivel(e.slug);
    return { visao: LIMITADO, slug: plausivel ? e.slug : '', token: plausivel ? e.token : '' };
  }
  const acesso = await abrirLink(e.slug, e.token, deps);
  const visao = acesso === null ? INVALIDO : await carregarVisao(acesso, e.params, agora, deps);
  return acesso === null || visao.tela === 'invalido' ? { visao: INVALIDO, slug: '', token: '' } : { visao, slug: acesso.slugAtual, token: e.token };
}

async function reescolher(
  a: Acesso,
  estado: EstadoDaVisita,
  pedido: PedidoLido,
  agora: Date,
  deps: DependenciasRemarcacao,
): Promise<VisaoRemarcacao> {
  const visita = itensDaVisita(estado.itens);
  const porItem = new Map(pedido.itens.map((i) => [i.itemId, i.item]));
  const itens = visita.flatMap((i) => porItem.get(i.id) ?? []);
  // Mudou entre a recusa e esta leitura: mostra como está agora.
  if (itens.length !== visita.length) return carregarVisao(a, {}, agora, deps, true);
  const salao = await lerSalao(a.publico);
  const r = await calcularReescolha(
    a.publico,
    { s: visita.map((i) => i.servicoId), data: partesLocais(itens[0].inicio, estado.fuso).data, itens },
    agora,
    { ajuste: ajusteDaVisita(estado.reservaId, visita) },
  );
  if (r === null) return visaoSoConsulta(estado, salao, 'oferta');
  // O horário voltou a ficar livre entre a recusa e a consulta: nada a reescolher.
  return r.resultado === 'reescolher' ? visaoReescolha(estado, salao, r) : { tela: 'falha' };
}

export type EntradaDoEnvio = { slug: string; token: string; params: ParametrosBrutos; ip: string };

/** POST: grava e devolve a tela seguinte. Só a cota de reserva é consumida. Erro inesperado → `falha`. */
export async function enviarRemarcacao(e: EntradaDoEnvio, agora: Date, deps: DependenciasRemarcacao = {}): Promise<VisaoRemarcacao> {
  let salaoId: string | null = null;
  try {
    const limite = await (deps.limitar ?? limitarPorIp)(e.ip, 'reserva', agora);
    if (!limite.permitido) return LIMITADO;
    const acesso = await abrirLink(e.slug, e.token, deps);
    if (acesso === null) return INVALIDO;
    salaoId = acesso.sistema.salaoId;
    const pedido = lerPedidoDoEnvio(e.params);
    if (pedido === null) return await carregarVisao(acesso, {}, agora, deps, true);

    const r = await remarcarVisita(
      acesso.sistema,
      {
        reservaId: acesso.reservaId,
        revisaoVista: pedido.revisao,
        itens: pedido.itens.map((i) => ({ itemId: i.itemId, profissionalId: i.item.profissionalId, inicio: i.item.inicio })),
      },
      agora,
      deps,
    );
    if (r.resultado === 'invalido') return INVALIDO;
    if (r.resultado === 'mudou') return await carregarVisao(acesso, {}, agora, deps, true);
    const estado = await repos().remarcacoesCliente.lerEstado(acesso.sistema, acesso.reservaId, agora);
    if (estado === null || itensDaVisita(estado.itens).length === 0) return INVALIDO;
    switch (r.resultado) {
      case 'remarcada':
      case 'repetida':
        return visaoSucesso(estado, await lerSalao(acesso.publico));
      case 'sem_mudanca':
        return visaoSemMudanca(estado, await lerSalao(acesso.publico));
      case 'so_consulta':
        return visaoSoConsulta(estado, await lerSalao(acesso.publico), r.causa);
      case 'horario_indisponivel':
        return await reescolher(acesso, estado, pedido, agora, deps);
    }
  } catch {
    console.error(JSON.stringify({ evento: 'remarcacao.falha', em: agora.toISOString(), salaoId, codigo: 'inesperado' }));
    return { tela: 'falha' };
  }
}
