// Dados em memória da vitrine /dev/remarcar (D-058): a disponibilidade fabricada de /dev/reserva com as MESMAS
// funções puras da página real (`lerPassoDaVisita`, `visaoDoPasso`…).
import { EQUIPE_DEMO, FUSO_DEMO, JANELA_DEMO, SERVICOS_DEMO, diaDoExemplo, visaoDaSemanaVazia, visaoDemonstracao } from '@/app/dev/reserva/dados';
import { lerPassoDaVisita } from '@/server/remarcacao-publica/passos';
import type { PedidoLido } from '@/server/remarcacao-publica/passos';
import type { VisaoRemarcacao } from '@/server/remarcacao-publica/tipos';
import { visaoDoPasso, visaoReescolha, visaoSemMudanca, visaoSoConsulta, visaoSucesso } from '@/server/remarcacao-publica/visao';
import type { EstadoDaVisita, ItemDaVisita } from '@/server/repos/remarcacao-cliente';
import { valorDoItem } from '@/server/reserva-publica/passos';
import type { ParametrosBrutos } from '@/server/reserva-publica/passos';
import { instanteDeHoraLocal, partesLocais, somarDias } from '@/server/tempo/fuso';
import type { DataCivil } from '@/server/tempo/fuso';

/** Escova com Ana às 09:00, Hidratação com Bia às 10:00, Manicure com Carla às 15:00 (web-design D-050 §5). */
const HORAS_MIN = [540, 600, 900];
const MS_MIN = 60_000;

function itemDemo(k: number, inicio: Date, profissionalId: string): ItemDaVisita {
  const sv = SERVICOS_DEMO[k];
  return {
    id: `d0580000-0000-4000-8000-00000000000${k}`,
    servicoId: sv.id,
    servicoNome: sv.nome,
    servicoAtivo: true,
    profissionalId,
    profissionalNome: EQUIPE_DEMO.find((p) => p.id === profissionalId)!.nome,
    profissionalAtivo: true,
    vinculado: true,
    inicio,
    fim: new Date(inicio.getTime() + sv.duracaoMin * MS_MIN),
    status: 'confirmado',
    precoCentavos: sv.precoCentavos,
    duracaoMin: sv.duracaoMin,
  };
}

const em = (d: DataCivil, min: number) => instanteDeHoraLocal(d, min, FUSO_DEMO);

function estadoDemo(itens: ItemDaVisita[]): EstadoDaVisita {
  return {
    reservaId: 'd0580000-0000-4000-8000-000000000100',
    clienteId: 'd0580000-0000-4000-8000-000000000200',
    status: 'confirmado',
    revisao: 0,
    clienteAnonimizada: false,
    fuso: FUSO_DEMO,
    itens: itens.sort((a, b) => a.inicio.getTime() - b.inicio.getTime()),
    remarcacoesRecentes: [],
  };
}

export const estadoDoExemplo = (hoje: DataCivil, servicos: number): EstadoDaVisita => {
  const dia = diaDoExemplo(hoje);
  return estadoDemo(HORAS_MIN.slice(0, servicos).map((min, k) => itemDemo(k, em(dia, min), EQUIPE_DEMO[k].id)));
};

export const salaoDemo = (comTelefone: boolean) => ({ nomeSalao: 'Studio Bela (demonstração)', telefone: comTelefone ? '+551134567890' : null });

export type OpcoesDemo = { vista?: string; servicos: number; comTelefone: boolean; params: ParametrosBrutos; agora: Date };

/** A visão da vista pedida; sem `vista`, o passo da query, navegável. */
export function visaoDaVitrine({ vista, servicos, comTelefone, params, agora }: OpcoesDemo): VisaoRemarcacao {
  const hoje = partesLocais(agora, FUSO_DEMO).data;
  const estado = estadoDoExemplo(hoje, servicos);
  const salao = salaoDemo(comTelefone);
  const dia = diaDoExemplo(somarDias(diaDoExemplo(hoje), 2));
  const passo = (q: ParametrosBrutos) =>
    visaoDemonstracao(lerPassoDaVisita(q, estado.itens, FUSO_DEMO, { hoje, janelaDias: JANELA_DEMO }), hoje, agora);
  const chave = (d: DataCivil) => `${d.ano}-${String(d.mes).padStart(2, '0')}-${String(d.dia).padStart(2, '0')}`;

  switch (vista) {
    case 'invalido':
    case 'limitado':
    case 'falha':
      return { tela: vista };
    case 'prazo':
      return visaoSoConsulta(estado, salao, 'prazo');
    case 'limite-diario':
      return visaoSoConsulta(estado, salao, 'limite_diario');
    case 'so-consulta':
      return visaoSoConsulta(estado, salao, 'oferta');
    case 'mudou':
      return visaoDoPasso(estado, salao, passo({}), true);
    case 'semana-vazia':
      return visaoDoPasso(estado, salao, visaoDaSemanaVazia(passo({})));
    case 'sem-mudanca':
      return visaoSemMudanca(estado, salao);
    case 'sucesso':
      return visaoSucesso(estado, salao);
    case 'conferencia': {
      // Um serviço muda de dia; com três, muda só o horário do primeiro (os outros ficam "Sem mudança").
      const destino = servicos > 1 ? estado.itens.map((i, k) => (k === 0 ? em(diaDoExemplo(hoje), 840) : i.inicio)) : [em(dia, 840)];
      const h = Object.fromEntries(destino.map((d, k) => [`h${k}`, valorDoItem(estado.itens[k].profissionalId, d)]));
      return visaoDoPasso(estado, salao, passo({ data: chave(partesLocais(destino[0], FUSO_DEMO).data), ...h }));
    }
    case 'tomado':
    case 'tomado-sem-horario':
      return tomado(estado, salao, dia, vista === 'tomado', agora);
    default:
      return visaoDoPasso(estado, salao, passo(params));
  }
}

/** Resposta do envio com o primeiro horário tomado (com três serviços, os dois primeiros). */
function tomado(estado: EstadoDaVisita, salao: ReturnType<typeof salaoDemo>, dia: DataCivil, comHorario: boolean, agora: Date): VisaoRemarcacao {
  const itens = estado.itens.map((i, k) => ({ profissionalId: i.profissionalId, inicio: em(dia, HORAS_MIN[k]) }));
  const s = estado.itens.map((i) => i.servicoId);
  const caidos = estado.itens.length > 1 ? [0, 1] : [0];
  const data = `${dia.ano}-${String(dia.mes).padStart(2, '0')}-${String(dia.dia).padStart(2, '0')}`;
  return visaoReescolha(estado, salao, {
    resultado: 'reescolher',
    fuso: FUSO_DEMO,
    data,
    mantidos: estado.itens.flatMap((i, k) =>
      caidos.includes(k)
        ? []
        : [{ indice: k, servicoId: i.servicoId, servicoNome: i.servicoNome, profissionalId: i.profissionalId, profissionalNome: i.profissionalNome, inicioIso: itens[k].inicio.toISOString(), fimIso: new Date(itens[k].inicio.getTime() + i.duracaoMin * MS_MIN).toISOString(), precoCentavos: i.precoCentavos, duracaoMin: i.duracaoMin }],
    ),
    itens: caidos.map((k) => {
      const hoje = partesLocais(agora, FUSO_DEMO).data;
      const v = visaoDemonstracao({ passo: 'servico', s: [s[k]], data: dia, indice: 0, itens: [null], preSelecionado: null, alterando: false, filtro: null, aviso: null }, hoje, agora);
      const profissionais = v.passo === 'servico' ? v.profissionais : [];
      const anterior = itens[k].inicio.toISOString();
      return {
        indice: k,
        servicoId: s[k],
        servicoNome: estado.itens[k].servicoNome,
        horarioAnteriorIso: anterior,
        profissionalAnteriorNome: estado.itens[k].profissionalNome,
        profissionais: profissionais.map((p) => ({ ...p, horarios: comHorario ? p.horarios.filter((h) => h !== anterior) : [] })),
        caiu: true,
        preSelecionado: null,
      };
    }),
    consulta: { s, data, h: itens.map((x) => valorDoItem(x.profissionalId, x.inicio)) },
  });
}

/** Resposta simulada do envio: só confere a forma do pedido; nada é gravado. */
export function demonstrarEnvio(pedido: PedidoLido | null, agora: Date): VisaoRemarcacao {
  const hoje = partesLocais(agora, FUSO_DEMO).data;
  const atual = estadoDoExemplo(hoje, pedido?.itens.length === 3 ? 3 : 1);
  const salao = salaoDemo(true);
  const novos = pedido?.itens.flatMap(({ itemId, item }) => {
    const k = atual.itens.findIndex((i) => i.id === itemId);
    return k >= 0 && EQUIPE_DEMO.some((p) => p.id === item.profissionalId) ? [itemDemo(k, item.inicio, item.profissionalId)] : [];
  });
  if (novos === undefined || novos.length !== atual.itens.length) return visaoDaVitrine({ vista: 'mudou', servicos: atual.itens.length, comTelefone: true, params: {}, agora });
  const igual = novos.every((n) => atual.itens.some((i) => i.id === n.id && i.profissionalId === n.profissionalId && i.inicio.getTime() === n.inicio.getTime()));
  return igual ? visaoSemMudanca(atual, salao) : visaoSucesso(estadoDemo(novos), salao);
}

/** Nomes longos (critério 3 do web-design): só troca os textos da visão pronta. */
export const comNomesLongos = (v: VisaoRemarcacao): VisaoRemarcacao =>
  JSON.parse(
    JSON.stringify(v)
      .replaceAll('"Escova"', '"Escova modelada com hidratação profunda e finalização especial"')
      .replaceAll('"Ana"', '"Ana Carolina de Albuquerque Vasconcelos"'),
  ) as VisaoRemarcacao;
