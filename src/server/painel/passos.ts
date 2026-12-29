import type { SituacaoOperacional } from '@/domain/assinatura';
import { janelasDoDia } from '@/domain/disponibilidade/funcionamento';
import type { FatosDoSalao } from '@/server/repos/inicio';
import type { Funcionamento } from '@/server/salao/funcionamento-tipos';
import type { SemanaHoraria } from '@/server/semana/tipos';

// Decisão PURA dos passos da tela inicial (D-054 §2.1; RN-15 a RN-20). Sem banco, relógio nem next/*: a
// página e a vitrine /dev/painel usam a mesma função. A interseção jornada ∩ funcionamento é a do domínio
// (`janelasDoDia`), nunca copiada (RN-27).

export type ChavePasso = 'assinatura' | 'profissional' | 'servico' | 'jornada';
export type Causa = 'assinatura_pendente' | 'servico_sem_executor' | 'jornada_sem_executor' | 'fora_do_funcionamento';
export type Recomendado = 'perfil' | 'funcionamento' | 'fotos';
export type CampoDoPerfil = 'descricao' | 'endereco' | 'contato';

export type PassoEssencial = {
  chave: ChavePasso;
  feito: boolean;
  /** Só em passo pendente e quando a causa não é óbvia (RN-18). */
  causa: Causa | null;
  /** Só no passo `jornada` e com exatamente um candidato. */
  profissionalId: string | null;
};

export type EntradaDosPassos = {
  profissionaisAtivos: readonly string[];
  /** Ativos vinculados a serviço ofertável. */
  executores: readonly string[];
  jornadas: ReadonlyMap<string, SemanaHoraria>;
  funcionamento: Funcionamento;
  fatos: Omit<FatosDoSalao, 'funcionamento'>;
  situacao: SituacaoOperacional;
};

export type DecisaoDosPassos = {
  /** Sempre 4, na ordem da RN-16: o meio de pagamento vem primeiro. */
  essenciais: PassoEssencial[];
  /**
   * Profissional, serviço e jornada feitos. A assinatura fica de fora: sem ela o salão já recebe reservas, e a
   * frase do link (RN-24) depende só disto e da capacidade `agendar`.
   */
  configurado: boolean;
  /** Só os pendentes, na ordem da RN-19. */
  recomendados: Recomendado[];
  faltaNoPerfil: CampoDoPerfil[];
};

/** A semana tem ao menos um intervalo em algum dia. */
export const temJornada = (semana: SemanaHoraria | undefined): boolean =>
  (semana ?? []).some((d) => d.intervalos.length > 0);

/** Em algum dia, a jornada cruza o funcionamento (não informado não limita). */
function cruzaOFuncionamento(semana: SemanaHoraria | undefined, f: Funcionamento): boolean {
  return (semana ?? []).some(
    (d) => janelasDoDia(d.intervalos, f.definido ? (f.semana[d.diaSemana]?.intervalos ?? []) : null).length > 0,
  );
}

function passoDaJornada(e: EntradaDosPassos): PassoEssencial {
  const temExecutor = e.executores.length > 0;
  const candidatos = temExecutor ? e.executores : e.profissionaisAtivos;
  const comJornada = (ids: readonly string[]) => ids.some((id) => temJornada(e.jornadas.get(id)));
  // Sem serviço ofertável basta a jornada de alguém ativo: o funcionamento ainda não entra (RN-16).
  const feito = temExecutor
    ? candidatos.some((id) => cruzaOFuncionamento(e.jornadas.get(id), e.funcionamento))
    : comJornada(candidatos);
  let causa: Causa | null = null;
  if (!feito && comJornada(candidatos)) causa = 'fora_do_funcionamento';
  else if (!feito && comJornada(e.profissionaisAtivos)) causa = 'jornada_sem_executor';
  return { chave: 'jornada', feito, causa, profissionalId: candidatos.length === 1 ? candidatos[0] : null };
}

export function decidirPassos(e: EntradaDosPassos): DecisaoDosPassos {
  // Um executor existe se e só se há serviço ofertável (D-2).
  const temServicoOfertavel = e.executores.length > 0;
  const configuracao: PassoEssencial[] = [
    { chave: 'profissional', feito: e.profissionaisAtivos.length > 0, causa: null, profissionalId: null },
    {
      chave: 'servico',
      feito: temServicoOfertavel,
      causa: !temServicoOfertavel && e.fatos.temServicoAtivo ? 'servico_sem_executor' : null,
      profissionalId: null,
    },
    passoDaJornada(e),
  ];
  const assinatura: PassoEssencial = {
    chave: 'assinatura',
    feito: e.situacao !== 'sem_assinatura' && e.situacao !== 'pendente',
    causa: e.situacao === 'pendente' ? 'assinatura_pendente' : null,
    profissionalId: null,
  };

  const faltaNoPerfil: CampoDoPerfil[] = [];
  if (!e.fatos.temDescricao) faltaNoPerfil.push('descricao');
  if (!e.fatos.temEndereco) faltaNoPerfil.push('endereco');
  if (!e.fatos.temContato) faltaNoPerfil.push('contato');

  const recomendados: Recomendado[] = [];
  if (faltaNoPerfil.length > 0) recomendados.push('perfil');
  if (!e.funcionamento.definido) recomendados.push('funcionamento');
  if (!e.fatos.temFoto) recomendados.push('fotos');

  return {
    essenciais: [assinatura, ...configuracao],
    configurado: configuracao.every((p) => p.feito),
    recomendados,
    faltaNoPerfil,
  };
}
