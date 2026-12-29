import { exigirEscopo } from '@/server/tenant/context';
import type { ContextoEscopado } from '@/server/tenant/context';
import { NaoEncontrado } from '@/server/tenant/erros';

import { ehUuid } from './ids';
import type { StatusReserva } from './tipos';
import type { Executor } from './transacao';

// Remarcação pelo link da pessoa (D-058): leitura da visita e uma linha em `reserva_remarcacao_cliente` por
// remarcação gravada. Serve à marca do painel, ao limite diário e ao e-mail ao gestor. Só ids e instantes no
// jsonb; nenhuma leitura daqui projeta nome, telefone ou e-mail da pessoa. Ordem de travas: a linha nasce
// depois dos itens e antes da mensagem, com a reserva já travada FOR UPDATE.

/** Item da visita como está agora, com o snapshot da reserva e a oferta atual do serviço. */
export type ItemDaVisita = {
  id: string;
  servicoId: string;
  servicoNome: string;
  servicoAtivo: boolean;
  profissionalId: string;
  profissionalNome: string;
  profissionalAtivo: boolean;
  /** O profissional ainda faz o serviço (`servico_profissional`). */
  vinculado: boolean;
  inicio: Date;
  fim: Date;
  status: StatusReserva;
  precoCentavos: number;
  duracaoMin: number;
};

export type EstadoDaVisita = {
  reservaId: string;
  clienteId: string;
  /** Derivado dos itens (D-050). */
  status: StatusReserva;
  revisao: number;
  clienteAnonimizada: boolean;
  fuso: string;
  /** Todos os itens, por (inicio, id). */
  itens: ItemDaVisita[];
  /** `criado_em` das remarcações pelo link nos últimos 2 dias (o dia civil é contado em TypeScript). */
  remarcacoesRecentes: Date[];
};

/** Posição de um item em `antes`/`depois`. */
export type PosicaoDoItem = { itemId: string; servicoId: string; profissionalId: string; inicio: Date; fim: Date };

export type ItemDoAviso = { servicoNome: string; profissionalNome: string; inicio: Date; fim: Date };
export type DadosDoAviso = {
  reservaId: string;
  salaoNome: string;
  fuso: string;
  /** null = salão sem gestor ou com e-mail não confirmado. */
  gestor: { nome: string; email: string } | null;
  antes: ItemDoAviso[];
  depois: ItemDoAviso[];
};

export interface RepoRemarcacaoCliente {
  /** UMA instrução SQL. null = malformada, inexistente ou de outro salão. */
  lerEstado(ctx: ContextoEscopado, reservaId: string, agora: Date): Promise<EstadoDaVisita | null>;
  /** `criado_em` = `agora`. O 23505 de (salão, reserva, revisão) é defeito e nunca é capturado. */
  registrar(
    ctx: ContextoEscopado,
    d: { reservaId: string; revisao: number; antes: readonly PosicaoDoItem[]; depois: readonly PosicaoDoItem[]; agora: Date },
  ): Promise<{ id: string }>;
  /** Linha, salão, gestor e nomes atuais por id. null = inexistente ou de outro salão. */
  lerAviso(ctx: ContextoEscopado, remarcacaoId: string): Promise<DadosDoAviso | null>;
}

type ItemBruto = {
  id: string;
  servico_id: string;
  servico_nome: string;
  servico_ativo: boolean;
  profissional_id: string;
  profissional_nome: string;
  profissional_ativo: boolean;
  vinculado: boolean;
  /** Milissegundos (não depende do TimeZone da sessão). */
  inicio_ms: number;
  fim_ms: number;
  status: StatusReserva;
  preco: number;
  duracao: number;
};

type EstadoBruto = {
  id: string;
  cliente_id: string;
  status: StatusReserva;
  revisao: number;
  cliente_anonimizada: boolean;
  fuso: string;
  itens: ItemBruto[];
  recentes_ms: number[];
};

type PosicaoGravada = { itemId: string; servicoId: string; profissionalId: string; inicio: string; fim: string };

const paraGravar = (p: PosicaoDoItem): PosicaoGravada => ({
  itemId: p.itemId,
  servicoId: p.servicoId,
  profissionalId: p.profissionalId,
  inicio: p.inicio.toISOString(),
  fim: p.fim.toISOString(),
});

const ehInstante = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));

/** O banco só garante duas listas não vazias do mesmo tamanho: a forma de cada item é conferida aqui. */
function lerPosicoes(v: unknown): PosicaoGravada[] {
  const ok =
    Array.isArray(v) &&
    v.every((x: Partial<Record<keyof PosicaoGravada, unknown>> | null) =>
      x !== null && typeof x === 'object' && ehUuid(x.itemId) && ehUuid(x.servicoId) && ehUuid(x.profissionalId) && ehInstante(x.inicio) && ehInstante(x.fim),
    );
  if (!ok) throw new Error('reserva_remarcacao_cliente: antes/depois malformado');
  return v as PosicaoGravada[];
}

export function criarRepoRemarcacaoCliente(db: Executor): RepoRemarcacaoCliente {
  return {
    async lerEstado(ctx, reservaId, agora) {
      const salaoId = exigirEscopo(ctx);
      if (!ehUuid(reservaId)) return null;
      const linhas = await db.$queryRaw<EstadoBruto[]>`
        SELECT r.id::text AS id, r.cliente_id::text AS cliente_id, r.status::text AS status, r.revisao,
               (c.anonimizada_em IS NOT NULL) AS cliente_anonimizada, sl.fuso,
               COALESCE((SELECT json_agg(json_build_object(
                                  'id', i.id, 'servico_id', i.servico_id, 'servico_nome', s.nome, 'servico_ativo', s.ativo,
                                  'profissional_id', i.profissional_id, 'profissional_nome', p.nome,
                                  'profissional_ativo', p.ativo,
                                  'vinculado', EXISTS (SELECT 1 FROM servico_profissional sp
                                                        WHERE sp.salao_id = i.salao_id AND sp.servico_id = i.servico_id
                                                          AND sp.profissional_id = i.profissional_id),
                                  'inicio_ms', (extract(epoch FROM i.inicio) * 1000)::bigint,
                                  'fim_ms', (extract(epoch FROM i.fim) * 1000)::bigint,
                                  'status', i.status, 'preco', i.preco_centavos, 'duracao', i.duracao_min)
                                ORDER BY i.inicio, i.id)
                           FROM reserva_item i
                           JOIN servico s ON s.salao_id = i.salao_id AND s.id = i.servico_id
                           JOIN profissional p ON p.salao_id = i.salao_id AND p.id = i.profissional_id
                          WHERE i.salao_id = r.salao_id AND i.reserva_id = r.id), '[]'::json) AS itens,
               COALESCE((SELECT json_agg((extract(epoch FROM x.criado_em) * 1000)::bigint)
                           FROM reserva_remarcacao_cliente x
                          WHERE x.salao_id = r.salao_id AND x.reserva_id = r.id
                            AND x.criado_em > ${agora}::timestamptz - interval '2 days'), '[]'::json) AS recentes_ms
          FROM reserva r
          JOIN cliente c ON c.salao_id = r.salao_id AND c.id = r.cliente_id
          JOIN salao sl ON sl.id = r.salao_id
         WHERE r.salao_id = ${salaoId}::uuid AND r.id = ${reservaId}::uuid`;
      const l = linhas[0];
      if (!l) return null;
      return {
        reservaId: l.id,
        clienteId: l.cliente_id,
        status: l.status,
        revisao: l.revisao,
        clienteAnonimizada: l.cliente_anonimizada,
        fuso: l.fuso,
        itens: l.itens.map((i) => ({
          id: i.id,
          servicoId: i.servico_id,
          servicoNome: i.servico_nome,
          servicoAtivo: i.servico_ativo,
          profissionalId: i.profissional_id,
          profissionalNome: i.profissional_nome,
          profissionalAtivo: i.profissional_ativo,
          vinculado: i.vinculado,
          inicio: new Date(Number(i.inicio_ms)),
          fim: new Date(Number(i.fim_ms)),
          status: i.status,
          precoCentavos: i.preco,
          duracaoMin: i.duracao,
        })),
        remarcacoesRecentes: l.recentes_ms.map((ms) => new Date(Number(ms))),
      };
    },

    async registrar(ctx, d) {
      const salaoId = exigirEscopo(ctx);
      if (!ehUuid(d.reservaId)) throw new NaoEncontrado();
      return db.reservaRemarcacaoCliente.create({
        data: {
          salaoId,
          reservaId: d.reservaId,
          revisao: d.revisao,
          antes: d.antes.map(paraGravar),
          depois: d.depois.map(paraGravar),
          criadoEm: d.agora,
        },
        select: { id: true },
      });
    },

    async lerAviso(ctx, remarcacaoId) {
      const salaoId = exigirEscopo(ctx);
      if (!ehUuid(remarcacaoId)) return null;
      const linha = await db.reservaRemarcacaoCliente.findFirst({
        where: { id: remarcacaoId, salaoId },
        select: { reservaId: true, antes: true, depois: true, salao: { select: { nome: true, fuso: true } } },
      });
      if (linha === null) return null;
      const antes = lerPosicoes(linha.antes);
      const depois = lerPosicoes(linha.depois);
      const todos = [...antes, ...depois];
      const [gestor, servicos, profissionais] = await Promise.all([
        db.usuario.findFirst({
          where: { salaoId, papel: 'gestor', emailConfirmadoEm: { not: null } },
          select: { nome: true, email: true },
        }),
        db.servico.findMany({ where: { salaoId, id: { in: todos.map((p) => p.servicoId) } }, select: { id: true, nome: true } }),
        db.profissional.findMany({ where: { salaoId, id: { in: todos.map((p) => p.profissionalId) } }, select: { id: true, nome: true } }),
      ]);
      const servicoPorId = new Map(servicos.map((s) => [s.id, s.nome]));
      const profissionalPorId = new Map(profissionais.map((p) => [p.id, p.nome]));
      const resolver = (ps: readonly PosicaoGravada[]): ItemDoAviso[] =>
        ps
          .map((p) => {
            const servicoNome = servicoPorId.get(p.servicoId.toLowerCase());
            const profissionalNome = profissionalPorId.get(p.profissionalId.toLowerCase());
            // Serviços e profissionais nunca são apagados: sem nome, a linha está corrompida.
            if (servicoNome === undefined || profissionalNome === undefined) {
              throw new Error('reserva_remarcacao_cliente: serviço ou profissional inexistente');
            }
            return { servicoNome, profissionalNome, inicio: new Date(p.inicio), fim: new Date(p.fim) };
          })
          .sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
      return {
        reservaId: linha.reservaId,
        salaoNome: linha.salao.nome,
        fuso: linha.salao.fuso,
        gestor,
        antes: resolver(antes),
        depois: resolver(depois),
      };
    },
  };
}
