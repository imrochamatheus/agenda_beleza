import type { EtiquetaDoRoteiro, ParadaDoRoteiro } from '@/components/ui/RoteiroDoDia';
import { ROTAS } from '@/config/navegacao';
import { formatarFaixaDeMinutos, formatarLista, formatarMinutosDoDia } from '@/lib/format';
import { recortarNoDia } from '@/server/agenda/faixas';
import { MENSAGENS_AGENDA } from '@/server/agenda/tipos';
import type { AgendaVista, BlocoDaAgenda, DiaDaAgenda, FaixaDoDia } from '@/server/agenda/tipos';
import { enderecoDoSalao } from '@/server/painel/endereco';
import type { DadosDoInicio } from '@/server/painel/leitura';
import type { ChavePasso, DecisaoDosPassos, PassoEssencial, Recomendado } from '@/server/painel/passos';

import { hrefDoBloco, nomeDaCliente, TEXTO_FALHA_NA_GRADE } from '../agenda/_componentes/Eventos';
import { hrefAgenda, hrefNovaReserva } from '../agenda/_componentes/links';
import { nomeDoProfissional, textoDaData } from '../agenda/_componentes/roteiro';
import {
  BOTOES,
  CAMPOS_DO_PERFIL,
  CAUSAS,
  PASSOS,
  TEXTOS_DIA,
  TEXTOS_JORNADA,
  TEXTOS_OPCIONAIS,
  TEXTOS_PAGINA,
  TEXTOS_PASSOS,
} from './textos';

// Montagem PURA da tela inicial (D-054 §2.3): dos dados lidos ao modelo só de textos e hrefs. A página real e a
// vitrine /dev/painel usam a mesma função. Sem banco, sem relógio (`agora` vem nos dados), sem next/*.

/** RN-8. */
export const LIMITE_DE_PROXIMOS = 8;
const DIA_MIN = 1440;

/** Rotas reais ou da vitrine. */
export type RotasDoInicio = { agenda: string; novaReserva: string; reserva: (id: string) => string };
export type LinkDoInicio = { rotulo: string; href: string };

export type PassoDoInicio = {
  chave: ChavePasso;
  titulo: string;
  estado: 'feito' | 'atual' | 'pendente';
  /** Causa ou, só no atual, a explicação. */
  texto: string | null;
  acao: LinkDoInicio;
};

export type ModeloDoInicio = {
  saudacao: string;
  passos: { progresso: string; itens: PassoDoInicio[] } | null;
  dia: {
    data: string;
    total: string | null;
    condicoes: string[];
    acoes: { novaReserva: { href: string; primaria: boolean } | null; verAgenda: string };
    paradas: ParadaDoRoteiro[];
    vazio: string | null;
    mais: LinkDoInicio | null;
    naoMarcados: { texto: string; href: string } | null;
    jornada: { aviso: string | null; cadastrar: string | null; minha: string | null };
  };
  /** null = papel profissional. */
  pagina: { frase: string; endereco: { texto: string; href: string; copiar: boolean } | null } | null;
  opcionais: { chave: Recomendado; rotulo: string; href: string; apoio: string }[];
};

type Atendimento = { bloco: BlocoDaAgenda; profissional: string };

/** Itens NÃO cancelados de todas as colunas, por início, nome do profissional e id (RN-5, RN-6). */
function atendimentosDoDia(vista: AgendaVista): Atendimento[] {
  return vista.colunas
    .flatMap((c) => {
      const profissional = nomeDoProfissional({ profissionalNome: c.nome, profissionalAtivo: c.ativo });
      return c.blocos.filter((b) => b.status !== 'cancelado').map((bloco) => ({ bloco, profissional }));
    })
    .sort(
      (a, b) =>
        a.bloco.inicio.getTime() - b.bloco.inicio.getTime() ||
        a.profissional.localeCompare(b.profissional, 'pt-BR') ||
        (a.bloco.itemId < b.bloco.itemId ? -1 : 1),
    );
}

function etiquetasDe(b: BlocoDaAgenda, agora: Date): EtiquetaDoRoteiro[] {
  const etiquetas: EtiquetaDoRoteiro[] = [];
  if (b.inicio <= agora) etiquetas.push({ texto: TEXTOS_DIA.emAndamento, variante: 'confirmado' });
  if (b.encaixe) etiquetas.push({ texto: MENSAGENS_AGENDA.encaixe, variante: 'encaixe' });
  if (b.temFalhaDeMensagem) etiquetas.push({ texto: TEXTO_FALHA_NA_GRADE, variante: 'falha' });
  return etiquetas;
}

function montarDia(d: DadosDoInicio, rotas: RotasDoInicio): Omit<ModeloDoInicio['dia'], 'acoes' | 'jornada'> {
  const { vista, agora } = d;
  const dia: DiaDaAgenda = vista.dias[0];
  const recortar = (inicio: Date, fim: Date): FaixaDoDia | null => recortarNoDia(inicio, fim, dia, vista.fuso);
  const todos = atendimentosDoDia(vista);
  const confirmados = todos.filter((a) => a.bloco.status === 'confirmado');
  const proximos = confirmados.filter((a) => a.bloco.fim > agora);
  const naoMarcados = confirmados.length - proximos.length;
  const hrefDoDia = hrefAgenda(rotas.agenda, { data: vista.data, visao: 'dia' });

  const condicoes: string[] = [];
  // RN-11: fechado com atendimentos (ou sem saber de todos) é condição; sem nenhum, vira o texto do lugar da lista.
  if (dia.salaoFechado && (todos.length > 0 || vista.truncada)) condicoes.push(TEXTOS_DIA.fechadoComAtendimentos);
  for (const b of vista.bloqueiosDoSalao) {
    const faixa = recortar(b.inicio, b.fim);
    if (faixa === null) continue;
    const inteiro = faixa.inicioMin === 0 && faixa.fimMin === DIA_MIN;
    condicoes.push(TEXTOS_DIA.bloqueio(inteiro ? null : formatarFaixaDeMinutos(faixa.inicioMin, faixa.fimMin), b.motivo));
  }

  const paradas = proximos.slice(0, LIMITE_DE_PROXIMOS).map(({ bloco, profissional }): ParadaDoRoteiro => {
    // Todo item da vista cruza o dia: o recorte existe (item que veio de ontem aparece a partir de 00:00).
    const faixa = recortar(bloco.inicio, bloco.fim)!;
    return {
      chave: bloco.itemId,
      hora: formatarMinutosDoDia(faixa.inicioMin),
      fim: formatarMinutosDoDia(faixa.fimMin),
      cliente: nomeDaCliente(bloco),
      href: hrefDoBloco(rotas.reserva, bloco),
      servico: bloco.servicoNome,
      ...(d.gestor !== null ? { profissional } : {}),
      detalhe: '',
      estado: 'escolhida',
      etiquetas: etiquetasDe(bloco, agora),
    };
  });

  let vazio: string | null = null;
  if (paradas.length === 0) {
    if (vista.truncada) vazio = TEXTOS_DIA.truncadaSemProximos;
    else if (todos.length > 0) vazio = TEXTOS_DIA.todosPassaram;
    else vazio = dia.salaoFechado ? TEXTOS_DIA.fechado : TEXTOS_DIA.semAtendimentos;
  }
  let mais: LinkDoInicio | null = null;
  if (vista.truncada) mais = { rotulo: TEXTOS_DIA.verTodos, href: hrefDoDia };
  else if (proximos.length > paradas.length) {
    mais = { rotulo: TEXTOS_DIA.mais(proximos.length - paradas.length), href: hrefDoDia };
  }

  return {
    data: textoDaData(dia.data),
    total: todos.length > 0 ? TEXTOS_DIA.total(todos.length, vista.truncada) : null,
    condicoes,
    paradas,
    vazio,
    mais,
    naoMarcados: naoMarcados > 0 ? { texto: TEXTOS_DIA.naoMarcados(naoMarcados, vista.truncada), href: hrefDoDia } : null,
  };
}

function acaoDoPasso(p: PassoEssencial): LinkDoInicio {
  switch (p.chave) {
    case 'profissional':
      return { rotulo: BOTOES.profissionais, href: ROTAS.profissionais };
    case 'servico':
      return { rotulo: BOTOES.servicos, href: ROTAS.servicos };
    case 'assinatura':
      return { rotulo: BOTOES.assinatura, href: ROTAS.assinatura };
    case 'jornada':
      if (p.causa === 'fora_do_funcionamento') return { rotulo: BOTOES.funcionamento, href: ROTAS.configuracoesFuncionamento };
      return p.profissionalId !== null
        ? { rotulo: BOTOES.jornada, href: ROTAS.jornada(p.profissionalId) }
        : { rotulo: BOTOES.profissionais, href: ROTAS.profissionais };
  }
}

function montarPassos(decisao: DecisaoDosPassos): ModeloDoInicio['passos'] {
  const feitos = decisao.essenciais.filter((p) => p.feito).length;
  if (feitos === decisao.essenciais.length) return null;
  const atual = decisao.essenciais.findIndex((p) => !p.feito);
  return {
    progresso: TEXTOS_PASSOS.progresso(feitos, decisao.essenciais.length),
    itens: decisao.essenciais.map((p, i) => {
      const { titulo, explicacao } = PASSOS[p.chave];
      const estado = p.feito ? 'feito' : i === atual ? 'atual' : 'pendente';
      const texto = p.causa !== null ? CAUSAS[p.causa] : estado === 'atual' ? explicacao : null;
      return { chave: p.chave, titulo, estado, texto, acao: acaoDoPasso(p) };
    }),
  };
}

function montarOpcionais(decisao: DecisaoDosPassos): ModeloDoInicio['opcionais'] {
  return decisao.recomendados.map((chave) => {
    switch (chave) {
      case 'teste':
        return { chave, href: ROTAS.assinatura, ...TEXTOS_OPCIONAIS.teste };
      case 'perfil': {
        const campos = formatarLista(decisao.faltaNoPerfil.map((c) => CAMPOS_DO_PERFIL[c]));
        const { rotulo, apoio } = TEXTOS_OPCIONAIS.perfil;
        return { chave, href: ROTAS.configuracoesPerfil, rotulo, apoio: apoio(campos) };
      }
      case 'funcionamento':
        return { chave, href: ROTAS.configuracoesFuncionamento, ...TEXTOS_OPCIONAIS.funcionamento };
      case 'fotos':
        return { chave, href: ROTAS.configuracoesFotos, ...TEXTOS_OPCIONAIS.fotos };
    }
  });
}

function montarPagina(d: DadosDoInicio, appUrl: string | undefined): ModeloDoInicio['pagina'] {
  if (d.gestor === null) return null;
  if (d.gestor.slug === null) return { frase: TEXTOS_PAGINA.semEndereco, endereco: null };
  // Precedência da RN-24; a negação conhecida vence a falha dos passos (D-7).
  let frase: string = TEXTOS_PAGINA.desconhecida;
  if (d.estado !== null && !d.estado.capacidades.agendar) frase = TEXTOS_PAGINA.indisponivel;
  else if (d.estado !== null && d.gestor.passos !== null) {
    frase = d.gestor.passos.configurado ? TEXTOS_PAGINA.aberta : TEXTOS_PAGINA.faltaPasso;
  }
  const { texto, absoluto } = enderecoDoSalao(appUrl, d.gestor.slug);
  return { frase, endereco: { texto, href: texto, copiar: absoluto } };
}

function montarJornada(d: DadosDoInicio, passos: ModeloDoInicio['passos']): ModeloDoInicio['dia']['jornada'] {
  if (d.proprio === null) return { aviso: null, cadastrar: null, minha: null };
  const minha = ROTAS.jornada(d.proprio.profissionalId);
  if (d.proprio.temJornada !== false) return { aviso: null, cadastrar: null, minha };
  if (d.gestor === null) return { aviso: TEXTOS_JORNADA.faltaProfissional, cadastrar: null, minha };
  // O passo pendente já leva a esta mesma jornada: não repetir.
  const jaNoPasso = passos?.itens.some((p) => p.chave === 'jornada' && p.estado !== 'feito' && p.acao.href === minha) ?? false;
  if (jaNoPasso) return { aviso: null, cadastrar: null, minha };
  return { aviso: TEXTOS_JORNADA.faltaGestor, cadastrar: d.estado?.capacidades.configurar ? minha : null, minha };
}

export function montarInicio(
  d: DadosDoInicio,
  o: { nomeUsuario: string; appUrl: string | undefined; rotas: RotasDoInicio },
): ModeloDoInicio {
  // RN-21: sem `configurar` (ou sem saber) não há passo a oferecer.
  const decisao = d.estado?.capacidades.configurar ? (d.gestor?.passos ?? null) : null;
  const passos = decisao === null ? null : montarPassos(decisao);
  return {
    saudacao: `Olá, ${o.nomeUsuario}`,
    passos,
    dia: {
      ...montarDia(d, o.rotas),
      acoes: {
        // Só a interface: a recusa real continua em `defineAcao`.
        novaReserva: d.estado?.capacidades.agendar
          ? { href: hrefNovaReserva(o.rotas.novaReserva, d.vista), primaria: passos === null }
          : null,
        verAgenda: hrefAgenda(o.rotas.agenda, { data: d.vista.data, visao: 'dia' }),
      },
      jornada: montarJornada(d, passos),
    },
    pagina: montarPagina(d, o.appUrl),
    opcionais: decisao !== null && passos === null ? montarOpcionais(decisao) : [],
  };
}
