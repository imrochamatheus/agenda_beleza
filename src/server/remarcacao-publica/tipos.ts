// Contratos client-safe da remarcação pelo link (D-058): tipos e textos (web-design §4, §5), sem imports de
// runtime de servidor. A visão sai do GET e também da ação (DD-4) e nunca leva preço, duração nem dado de quem
// marcou (RN-7).
import { ANTECEDENCIA_REMARCACAO_HORAS, LIMITE_REMARCACOES_POR_DIA } from '@/config/remarcacao';
import type { FaixaDaSemana, ProfissionalComHorarios } from '@/server/reserva-publica/tipos';

/** Por que a visita só pode ser consultada, na ordem em que as causas são testadas. */
export type Causa = 'prazo' | 'status_dos_itens' | 'salao' | 'oferta' | 'limite_diario';
/** O que a tela distingue: as demais causas têm o mesmo texto e nunca dizem qual foi. */
export type CausaVisivel = 'prazo' | 'limite_diario' | 'outra';

/** Item da visita ou da mudança. Instantes UTC (ISO); a tela formata no fuso do salão. */
export type ItemNaTela = { indice: number; servicoNome: string; profissionalNome: string; inicioIso: string; fimIso: string };
/** Um dia de atendimento, com os itens por início. `data` = 'AAAA-MM-DD' do salão. */
export type DiaNaTela = { data: string; itens: ItemNaTela[] };

/** Estado da URL desta página: como o do fluxo público, sem `s` (os serviços vêm da reserva). */
export type ConsultaRemarcacao = { data: string; h: (string | null)[] };

type Base = {
  nomeSalao: string;
  /** Telefone público do salão (E.164) ou null. */
  telefone: string | null;
  fuso: string;
  atual: DiaNaTela;
};
/** A visita mudou depois que a página foi aberta. */
type ComMudou = { mudou: boolean };

export type VisaoRemarcacao =
  | { tela: 'invalido' }
  | { tela: 'limitado' }
  | { tela: 'falha' }
  | (Base & ComMudou & { tela: 'so_consulta'; causa: CausaVisivel })
  | (Base & ComMudou & { tela: 'dia'; servicos: string[]; faixa: FaixaDaSemana })
  | (Base & {
      tela: 'servico';
      /** Nomes, na ordem da visita. */
      servicos: string[];
      indice: number;
      data: string;
      escolhidos: ItemNaTela[];
      pendentes: number[];
      profissionais: ProfissionalComHorarios[];
      opcoesDeFiltro: { id: string; nome: string }[];
      filtro: string | null;
      preSelecionado: string | null;
      alterando: boolean;
      vazio: 'calendario' | 'conflito' | null;
      aviso: 'sem_selecao' | 'horario_indisponivel' | 'profissional_indisponivel' | null;
      horarioPerdidoIso: string | null;
      consulta: ConsultaRemarcacao;
      /** Só no primeiro serviço. */
      faixa: FaixaDaSemana | null;
    })
  | (Base & {
      tela: 'conferencia';
      novo: { data: string; itens: (ItemNaTela & { igual: boolean })[] };
      /** Escolha igual ao atual: a tela não tem envio. */
      igual: boolean;
      consulta: ConsultaRemarcacao;
      envio: { revisao: number; itens: { itemId: string; valor: string }[] };
    })
  | (Base & {
      tela: 'reescolha';
      data: string;
      mantidos: ItemNaTela[];
      itens: { indice: number; servicoNome: string; horarioAnteriorIso: string; profissionalAnteriorNome: string | null; profissionais: ProfissionalComHorarios[] }[];
      consulta: ConsultaRemarcacao;
    })
  /** `atual` já é o agendamento novo. */
  | (Base & { tela: 'sucesso' });

export type TelaDe<T extends VisaoRemarcacao['tela']> = Extract<VisaoRemarcacao, { tela: T }>;

/** Campos do POST; os itens são `i<k>` (id do item) e `h<k>` (`<profissionalId>_<isoUTC>`). */
export const CAMPOS_REMARCACAO = { slug: 'slug', token: 'token', revisao: 'revisao' } as const;

// Trocar por `siteConfig.confirmacao` quando o PR 115 entrar.
export const TEXTO_CONFIRMACAO = 'Plim, marcado!';

/** Textos da tela. Recebem nomes, datas e horas já formatados por `src/lib/format.ts`. */
export const TEXTOS_REMARCACAO = {
  tituloAba: 'Remarcar horário',
  titulo: 'Seu agendamento',
  rotuloAtual: 'Agendamento atual',
  rotuloNovo: 'Novo agendamento',
  rotuloNovoDia: 'Seu novo dia',
  rotuloSucesso: 'Seu dia',
  mudarTitulo: 'Mudar o horário',
  mudarTexto: `Você pode remarcar até ${ANTECEDENCIA_REMARCACAO_HORAS} horas antes do horário marcado.`,
  escolhaODia: 'Escolha o novo dia',
  apoioUm: 'Os dias riscados não têm horário livre.',
  apoioVarios: 'Os dias riscados não têm horário livre para todos os serviços.',
  semDiaTitulo: 'Escolha um dia para ver os horários',
  semDiaUm: 'Os horários aparecem aqui, separados por profissional.',
  semDiaVarios: (servico: string) => `Primeiro você escolhe o horário de ${servico}. Depois, o dos outros.`,
  semanaVaziaTitulo: 'Nenhum dia desta semana tem horário',
  semanaVaziaComProxima: 'Veja a próxima semana.',
  semanaVaziaUltima: 'Esta é a última semana aberta. Volte à semana anterior.',
  semanaVaziaUnica: 'Não há dias abertos agora. Fale com o salão ou tente mais tarde.',
  frase: (servico: string, data: string, hora: string, profissional: string) =>
    `Escolha o horário de ${servico}. O atual é ${data}, às ${hora}, com ${profissional}.`,
  semSelecao: (servico: string) => `Escolha um horário para ${servico}.`,
  continuar: 'Continuar',
  conferir: 'Conferir mudança',
  vazioTitulo: (servico: string) => `Nenhum horário para ${servico} neste dia`,
  vazioTexto: 'Escolha outro dia.',
  conflitoTitulo: (servico: string) => `Os horários de ${servico} coincidem com os que você já escolheu`,
  conflitoTexto: 'Altere o outro serviço ou escolha outro dia.',
  outroDia: 'Escolher outro dia',
  confiraTitulo: 'Confira a mudança',
  antes: (dia: string) => `Antes: ${dia}`,
  depois: (dia: string) => `Depois: ${dia}`,
  semMudancaNoItem: 'Sem mudança',
  soMudaDepois: 'Seu horário atual só muda depois que você confirmar.',
  confirmar: 'Confirmar novo horário',
  confirmando: 'Confirmando…',
  manter: 'Manter como está',
  igual: 'Este já é o seu horário. Para remarcar, escolha outro dia ou outro horário.',
  remarcado: 'Seu horário foi remarcado.',
  agendaAtualizada: 'A agenda do salão já está atualizada. Este link continua mostrando o seu agendamento.',
  entreServicos: 'Entre um serviço e outro você pode sair do salão: chegue alguns minutos antes de cada horário.',
  reescolhaTitulo: 'Escolha outro horário',
  reescolhaUm: (hora: string, servico: string, profissional: string | null) =>
    `O horário das ${hora} de ${servico}${profissional === null ? '' : ` com ${profissional}`} não está mais livre. Seu agendamento continua como estava.`,
  reescolhaVarios: (lista: string) => `Os horários de ${lista} não estão mais livres. Seu agendamento continua como estava.`,
  reescolhaBloco: (servico: string) => `Novo horário para ${servico}`,
  reescolhaSemHorarioTitulo: (servico: string) => `Não há mais horários para ${servico} neste dia`,
  reescolhaSemHorarioTexto: 'Escolha outro dia. Seu agendamento continua como estava.',
  mudou: 'Seu agendamento mudou depois que você abriu esta página. Veja como está agora.',
  falha: 'Não deu para confirmar agora. Abra o link de novo para ver como está o seu horário.',
  invalidoTitulo: 'Link inválido',
  invalido: 'Link inválido ou expirado.',
  invalidoAjuda: 'Se você tem um horário marcado, fale com o salão.',
  limitadoTitulo: 'Espere um pouco',
  limitado: 'Muitas tentativas em pouco tempo. Espere alguns minutos e abra o link de novo.',
  soConsulta: {
    prazo: `Faltam menos de ${ANTECEDENCIA_REMARCACAO_HORAS} horas para o seu horário. Para mudar ou cancelar, fale direto com o salão.`,
    limite_diario: `Você já mudou este agendamento ${LIMITE_REMARCACOES_POR_DIA} vezes hoje. Para mudar de novo ou cancelar, fale com o salão.`,
    outra: 'Não dá para mudar este agendamento por aqui. Para mudar ou cancelar, fale com o salão.',
  } satisfies Record<CausaVisivel, string>,
  contato: 'Para cancelar ou trocar um serviço, fale com o salão',
  ligarPara: (telefone: string) => `Ligar para ${telefone}`,
} as const;
