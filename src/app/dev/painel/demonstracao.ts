import { ROTAS } from '@/config/navegacao';
import { decidirEstadoEfetivo } from '@/domain/assinatura';
import type { EstadoAssinatura, EstadoBruto } from '@/domain/assinatura';
import { montarVista } from '@/server/agenda/montagem';
import type { BlocoDaAgenda, BloqueioDaAgenda, OpcaoDeProfissional, StatusAgenda } from '@/server/agenda/tipos';
import type { DadosDoInicio } from '@/server/painel/leitura';
import { decidirPassos, temJornada } from '@/server/painel/passos';
import type { EntradaDosPassos } from '@/server/painel/passos';
import type { Funcionamento } from '@/server/salao/funcionamento-tipos';
import { montarSemana } from '@/server/semana/montagem';
import type { SemanaHoraria } from '@/server/semana/tipos';
import { instanteDeHoraLocal, partesLocais } from '@/server/tempo/fuso';

import type { RotasDoInicio } from '../../painel/_inicio/montagem';

// Dados em memória da vitrine /dev/painel (D-054 §4), com relógio fixo. Cada vista descreve só o que muda; a
// agenda, o estado e os passos saem das MESMAS funções puras da página real, e o modelo nunca é escrito à mão.

export const FUSO = 'America/Sao_Paulo';
/** Segunda-feira, 28/12/2026, 10:20 em São Paulo. */
export const AGORA = new Date('2026-12-28T13:20:00Z');
export const NOME_SALAO = 'Salão Exemplo';
export const NOME_GESTORA = 'Helena';
const APP_URL_DEMONSTRACAO = 'https://agenda.exemplo.com.br';

/** As rotas da vitrine: `demo-r1` existe em /dev/agenda, para o clique na primeira parada abrir uma página real. */
export const ROTAS_DEMONSTRACAO: RotasDoInicio = {
  agenda: ROTAS.devAgenda,
  novaReserva: ROTAS.devReservaNova,
  reserva: (id) => `${ROTAS.devAgenda}?reserva=${encodeURIComponent(id)}`,
};

const ANA: OpcaoDeProfissional = { id: 'demo-ana', nome: 'Ana', ativo: true };
const BIA: OpcaoDeProfissional = { id: 'demo-bia', nome: 'Bia', ativo: true };
const CARLA: OpcaoDeProfissional = { id: 'demo-carla', nome: 'Carla', ativo: false };

const HOJE = partesLocais(AGORA, FUSO).data;
const semana = (inicioMin: number, fimMin: number, dias = [1, 2, 3, 4, 5, 6]): SemanaHoraria =>
  montarSemana(dias.map((diaSemana) => ({ diaSemana, inicioMin, fimMin })));
const JORNADA = semana(9 * 60, 18 * 60);
const ABERTO: Funcionamento = { definido: true, semana: semana(8 * 60, 19 * 60) };
const FECHADO_HOJE: Funcionamento = { definido: true, semana: semana(8 * 60, 19 * 60, [2, 3, 4, 5, 6]) };

type Item = {
  inicioMin: number;
  duracaoMin?: number;
  cliente?: string | null;
  servico?: string;
  prof?: OpcaoDeProfissional;
  status?: StatusAgenda;
  encaixe?: boolean;
  falha?: boolean;
};

function blocosDe(itens: readonly Item[]): BlocoDaAgenda[] {
  return itens.map((i, n) => {
    const duracaoMin = i.duracaoMin ?? 60;
    const inicio = instanteDeHoraLocal(HOJE, i.inicioMin, FUSO);
    return {
      itemId: `demo-r${n + 1}-i1`,
      reservaId: `demo-r${n + 1}`,
      profissionalId: (i.prof ?? ANA).id,
      inicio,
      fim: new Date(inicio.getTime() + duracaoMin * 60_000),
      status: i.status ?? 'confirmado',
      origem: 'equipe',
      encaixe: i.encaixe ?? false,
      clienteNome: i.cliente === undefined ? 'Maria Souza' : i.cliente,
      servicoNome: i.servico ?? 'Corte feminino',
      precoCentavos: 9000,
      duracaoMin,
      temFalhaDeMensagem: i.falha ?? false,
      posicao: null,
    };
  });
}

/** O primeiro é o `demo-r1`: em andamento às 10:20. */
const PROXIMOS: readonly Item[] = [
  { inicioMin: 600, cliente: 'Maria Souza' },
  { inicioMin: 630, duracaoMin: 45, cliente: 'Lúcia Prado', servico: 'Manicure', prof: BIA, falha: true },
  { inicioMin: 690, duracaoMin: 30, cliente: 'Joana Lima', servico: 'Escova', encaixe: true },
  { inicioMin: 840, cliente: null, servico: 'Hidratação', prof: BIA },
  { inicioMin: 900, duracaoMin: 45, cliente: 'Renata Alves', servico: 'Manicure', prof: CARLA },
];
const PASSADOS: readonly Item[] = [
  { inicioMin: 480, duracaoMin: 30, cliente: 'Paula Reis', servico: 'Escova', status: 'concluido' },
  { inicioMin: 540, duracaoMin: 30, cliente: 'Vera Dias', servico: 'Escova' },
  { inicioMin: 570, duracaoMin: 30, cliente: 'Olga Melo', servico: 'Escova', prof: BIA },
  { inicioMin: 600, cliente: 'Cancelada', status: 'cancelado', prof: BIA },
];
const repetir = (n: number, inicioMin: number, passoMin: number): Item[] =>
  Array.from({ length: n }, (_, i) => ({
    inicioMin: inicioMin + i * passoMin,
    duracaoMin: passoMin,
    cliente: `Cliente ${i + 1}`,
    servico: 'Escova',
    prof: i % 2 === 0 ? ANA : BIA,
  }));

type Cenario = {
  itens: readonly Item[];
  bloqueios: readonly BloqueioDaAgenda[];
  profissionais: readonly OpcaoDeProfissional[];
  executores: readonly string[];
  jornadas: ReadonlyMap<string, SemanaHoraria>;
  funcionamento: Funcionamento;
  fatos: EntradaDosPassos['fatos'];
  /** null = a leitura do estado e dos passos falhou. */
  estado: EstadoBruto | null;
  slug: string;
  appUrl: string | undefined;
  truncada: boolean;
  /** Perfil de quem está na tela; `papel: 'profissional'` só vê o próprio. */
  papel: 'gestor' | 'profissional';
  proprio: string | null;
};

const assinatura = (estado: EstadoAssinatura): EstadoBruto => ({
  suspensoManualEm: null,
  assinatura: { estado, carenciaAte: null, acessoAte: null },
});
const EM_TESTE = assinatura('em_teste');
const SEM_ASSINATURA: EstadoBruto = { suspensoManualEm: null, assinatura: null };
const TUDO = { temDescricao: true, temEndereco: true, temContato: true, temFoto: true, temServicoAtivo: true };
const NADA = { temDescricao: false, temEndereco: false, temContato: false, temFoto: false, temServicoAtivo: false };

const PRONTO: Cenario = {
  itens: PROXIMOS,
  bloqueios: [],
  profissionais: [ANA, BIA, CARLA],
  executores: [ANA.id, BIA.id],
  jornadas: new Map([[ANA.id, JORNADA], [BIA.id, JORNADA]]),
  funcionamento: { definido: false },
  fatos: { ...NADA, temDescricao: true, temServicoAtivo: true },
  estado: EM_TESTE,
  slug: 'studio-aurora',
  appUrl: APP_URL_DEMONSTRACAO,
  truncada: false,
  papel: 'gestor',
  proprio: ANA.id,
};
const COMPLETO: Partial<Cenario> = { funcionamento: ABERTO, fatos: TUDO, estado: assinatura('ativa') };
const NOVO: Partial<Cenario> = {
  itens: [],
  profissionais: [],
  executores: [],
  jornadas: new Map(),
  fatos: NADA,
  estado: SEM_ASSINATURA,
  proprio: null,
};

const bloqueio = (inicioMin: number, fimMin: number, motivo: string | null): BloqueioDaAgenda => ({
  id: `demo-b${inicioMin}`,
  profissionalId: null,
  inicio: instanteDeHoraLocal(HOJE, inicioMin, FUSO),
  fim: instanteDeHoraLocal(HOJE, fimMin, FUSO),
  motivo,
});

const VISTAS = {
  pronto: {},
  completo: COMPLETO,
  novo: NOVO,
  meio: { ...NOVO, estado: EM_TESTE, profissionais: [ANA] },
  'causa-servico': {
    ...NOVO,
    estado: EM_TESTE,
    profissionais: [ANA, CARLA],
    fatos: { ...NADA, temServicoAtivo: true },
  },
  'causa-jornada': { itens: [], executores: [ANA.id], jornadas: new Map([[BIA.id, JORNADA]]), proprio: null },
  'causa-funcionamento': { itens: [], funcionamento: { definido: true, semana: semana(19 * 60, 22 * 60) } },
  pendente: { ...COMPLETO, itens: [], estado: assinatura('pendente') },
  suspenso: { ...COMPLETO, estado: assinatura('suspensa') },
  vazio: { ...COMPLETO, itens: [] },
  terminou: { ...COMPLETO, itens: PASSADOS },
  fechado: { ...COMPLETO, itens: [], funcionamento: FECHADO_HOJE },
  'fechado-encaixe': {
    ...COMPLETO,
    itens: [{ inicioMin: 660, encaixe: true }],
    funcionamento: FECHADO_HOJE,
    bloqueios: [bloqueio(14 * 60, 16 * 60, 'dedetização')],
  },
  cheio: { ...COMPLETO, itens: [...repetir(12, 660, 30), ...PASSADOS] },
  truncado: { ...COMPLETO, itens: [...PASSADOS, ...repetir(196, 630, 4)], truncada: true },
  falha: { estado: null },
  'sem-endereco': { ...COMPLETO, appUrl: 'endereco-invalido' },
  profissional: { ...COMPLETO, papel: 'profissional' },
  'profissional-sem-jornada': { ...COMPLETO, itens: [], jornadas: new Map(), papel: 'profissional' },
  longo: {
    itens: [{ inicioMin: 600, cliente: 'M'.repeat(100), servico: 'W'.repeat(100), encaixe: true, falha: true }],
    slug: 'w'.repeat(60),
  },
} satisfies Record<string, Partial<Cenario>>;

export type Vista = keyof typeof VISTAS;
export const NOMES_DAS_VISTAS = Object.freeze(Object.keys(VISTAS)) as readonly Vista[];
export const ehVista = (v: unknown): v is Vista => typeof v === 'string' && Object.hasOwn(VISTAS, v);

export type Demonstracao = {
  dados: DadosDoInicio;
  papel: 'gestor' | 'profissional';
  nomeUsuario: string;
  appUrl: string | undefined;
};

export function demonstrar(vista: Vista): Demonstracao {
  const c: Cenario = { ...PRONTO, ...(VISTAS[vista] as Partial<Cenario>) };
  const ehGestor = c.papel === 'gestor';
  const visiveis = ehGestor ? c.profissionais : c.profissionais.filter((p) => p.id === c.proprio);
  const estado = c.estado === null ? null : decidirEstadoEfetivo(c.estado, AGORA);
  const passos =
    estado === null
      ? null
      : decidirPassos({
          profissionaisAtivos: c.profissionais.filter((p) => p.ativo).map((p) => p.id),
          executores: c.executores,
          jornadas: c.jornadas,
          funcionamento: c.funcionamento,
          fatos: c.fatos,
          situacao: estado.estado,
        });
  return {
    papel: c.papel,
    nomeUsuario: ehGestor ? NOME_GESTORA : ANA.nome,
    appUrl: c.appUrl,
    dados: {
      vista: montarVista({
        data: HOJE,
        visao: 'dia',
        fuso: FUSO,
        hoje: HOJE,
        profissionais: visiveis,
        filtro: ehGestor ? null : c.proprio,
        colunaSempre: !ehGestor,
        comOpcoes: ehGestor,
        blocos: blocosDe(c.itens).filter((b) => visiveis.some((p) => p.id === b.profissionalId)),
        bloqueios: c.bloqueios,
        jornadas: c.jornadas,
        funcionamento: c.funcionamento,
        truncada: c.truncada,
      }),
      agora: AGORA,
      estado,
      gestor: ehGestor ? { passos, slug: c.slug } : null,
      proprio: c.proprio === null ? null : { profissionalId: c.proprio, temJornada: temJornada(c.jornadas.get(c.proprio)) },
    },
  };
}
