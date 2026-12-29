import type { EstadoEfetivo } from '@/domain/assinatura';
import { consultarAgenda } from '@/server/agenda/consultar';
import type { AgendaVista } from '@/server/agenda/tipos';
import { estadoEfetivoDaRequisicao } from '@/server/assinatura/estado-da-requisicao';
import { pode } from '@/server/auth/permissoes';
import { lerSemana } from '@/server/jornadas/leitura';
import { repos } from '@/server/repos';
import type { FatosDoSalao } from '@/server/repos/inicio';
import type { Funcionamento } from '@/server/salao/funcionamento-tipos';
import { montarSemana } from '@/server/semana/montagem';
import type { SemanaHoraria } from '@/server/semana/tipos';
import type { TenantContext } from '@/server/tenant/context';

import { decidirPassos, temJornada } from './passos';
import type { DecisaoDosPassos } from './passos';

// Leitura da tela inicial do painel (D-054 §2.2). SOMENTE LEITURA. O número de instruções SQL é constante por
// papel (RN-26): agenda 6 + estado 1 + 4 do gestor ou 1 do profissional. A agenda propaga a falha, como em
// /painel/agenda; as demais leituras falham em silêncio para a pessoa (RN-25), com um aviso no log.

export type DadosDoInicio = {
  vista: AgendaVista;
  agora: Date;
  /** null = a leitura falhou. */
  estado: EstadoEfetivo | null;
  /** null = papel profissional: passos e endereço nem são lidos (RN-2). */
  gestor: { passos: DecisaoDosPassos | null; slug: string | null } | null;
  /** null = sem perfil de profissional. `temJornada` null = não se sabe, ou o perfil está inativo. */
  proprio: { profissionalId: string; temJornada: boolean | null } | null;
};

type Leitura = 'estado' | 'slug' | 'passos' | 'jornada';

/** Engole QUALQUER erro e registra só o nome da leitura, o salão e o tipo do erro (sem dados nem mensagem). */
async function tentar<T>(leitura: Leitura, ctx: TenantContext, fn: () => T | Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (e) {
    const erro = e instanceof Error ? e.name : 'desconhecido';
    console.warn(JSON.stringify({ evento: 'painel.leitura_falhou', leitura, salaoId: ctx.salaoId, erro }));
    return null;
  }
}

type BaseDosPassos = { fatos: FatosDoSalao; executores: string[]; jornadas: Map<string, SemanaHoraria> };

async function lerBaseDosPassos(ctx: TenantContext): Promise<BaseDosPassos> {
  const r = repos();
  // Em sequência: `consultarAgenda` já ocupa várias conexões do pool ao mesmo tempo.
  const fatos = await r.inicio.fatosDoSalao(ctx);
  const executores = await r.inicio.executoresDeServicoOfertavel(ctx);
  const linhas = await r.agenda.listarJornadas(ctx, null);
  const porProfissional = new Map<string, (typeof linhas)[number][]>();
  for (const l of linhas) {
    const lista = porProfissional.get(l.profissionalId) ?? [];
    lista.push(l);
    porProfissional.set(l.profissionalId, lista);
  }
  return { fatos, executores, jornadas: new Map([...porProfissional].map(([id, l]) => [id, montarSemana(l)])) };
}

function passosDe(base: BaseDosPassos, vista: AgendaVista, estado: EstadoEfetivo): DecisaoDosPassos {
  const { funcionamento: dto, ...fatos } = base.fatos;
  const funcionamento: Funcionamento = dto.definido ? { definido: true, semana: montarSemana(dto.linhas) } : { definido: false };
  return decidirPassos({
    profissionaisAtivos: vista.profissionais.filter((p) => p.ativo).map((p) => p.id),
    executores: base.executores,
    jornadas: base.jornadas,
    funcionamento,
    fatos,
    situacao: estado.estado,
  });
}

export async function lerInicio(ctx: TenantContext, agora: Date): Promise<DadosDoInicio> {
  // Papel pela matriz, nunca pela presença de `profissionalId` (RN-2): o gestor que atende é gestor.
  const ehGestor = pode(ctx.papel, 'salao.configurar') === 'salao';
  const { profissionalId } = ctx;
  const doGestor = async () => {
    const slug = await tentar('slug', ctx, () => repos().saloes.slugAtual(ctx));
    return { slug, base: await tentar('passos', ctx, () => lerBaseDosPassos(ctx)) };
  };
  const doProfissional = async () =>
    profissionalId === null ? null : tentar('jornada', ctx, async () => temJornada(await lerSemana(ctx, profissionalId)));

  const [vista, estado, bloco] = await Promise.all([
    consultarAgenda(ctx, {}, agora),
    tentar('estado', ctx, () => estadoEfetivoDaRequisicao(ctx, agora)),
    ehGestor ? doGestor() : doProfissional(),
  ]);

  if (bloco === null || typeof bloco === 'boolean') {
    return {
      vista,
      agora,
      estado,
      gestor: null,
      proprio: profissionalId === null ? null : { profissionalId, temJornada: bloco },
    };
  }

  const { slug, base } = bloco;
  const passos = base !== null && estado !== null ? await tentar('passos', ctx, () => passosDe(base, vista, estado)) : null;
  // Perfil inativo do gestor: ele não atende, então não se fala da jornada dele.
  const atende = vista.profissionais.some((p) => p.id === profissionalId && p.ativo);
  return {
    vista,
    agora,
    estado,
    gestor: { passos, slug },
    proprio:
      profissionalId === null
        ? null
        : { profissionalId, temJornada: base !== null && atende ? temJornada(base.jornadas.get(profissionalId)) : null },
  };
}
