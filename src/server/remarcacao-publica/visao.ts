// Montagem da `VisaoRemarcacao` (D-058 design §3.4). Pura: recebe o estado da reserva e a visão do passo do
// fluxo público e tira dela preço e duração (RN-7). O fim só aparece no agendamento atual e no sucesso.
import type { EstadoDaVisita, ItemDaVisita } from '@/server/repos/remarcacao-cliente';
import { chaveDeData, valorDoItem } from '@/server/reserva-publica/passos';
import type { ConsultaDaUrl, ItemEscolhido, ReescolhaDosItens, VisaoDoPasso } from '@/server/reserva-publica/tipos';

import { dataDaVisita } from './passos';
import { itensDaVisita } from './situacao';
import type { Causa, CausaVisivel, ConsultaRemarcacao, DiaNaTela, ItemNaTela, VisaoRemarcacao } from './tipos';

export type SalaoNaTela = { nomeSalao: string; telefone: string | null };

const itemAtual = (i: ItemDaVisita, indice: number): ItemNaTela => ({
  indice,
  servicoNome: i.servicoNome,
  profissionalNome: i.profissionalNome,
  inicioIso: i.inicio.toISOString(),
  fimIso: i.fim.toISOString(),
});

const itemNovo = (i: ItemEscolhido): ItemNaTela => ({
  indice: i.indice,
  servicoNome: i.servicoNome,
  profissionalNome: i.profissionalNome,
  inicioIso: i.inicioIso,
  fimIso: i.fimIso,
});

const consultaSemServicos = (q: ConsultaDaUrl): ConsultaRemarcacao => ({ data: q.data ?? '', h: [...(q.h ?? [])] });

export const causaVisivel = (c: Causa): CausaVisivel => (c === 'prazo' || c === 'limite_diario' ? c : 'outra');

function base(e: EstadoDaVisita, salao: SalaoNaTela) {
  const visita = itensDaVisita(e.itens);
  const atual: DiaNaTela = { data: chaveDeData(dataDaVisita(visita, e.fuso)), itens: visita.map(itemAtual) };
  return { nomeSalao: salao.nomeSalao, telefone: salao.telefone, fuso: e.fuso, atual };
}

export const visaoSoConsulta = (e: EstadoDaVisita, salao: SalaoNaTela, causa: Causa, mudou = false): VisaoRemarcacao => ({
  tela: 'so_consulta',
  ...base(e, salao),
  causa: causaVisivel(causa),
  mudou,
});

export const visaoSucesso = (e: EstadoDaVisita, salao: SalaoNaTela): VisaoRemarcacao => ({ tela: 'sucesso', ...base(e, salao) });

/** Confirmar o horário que já é o atual: a conferência sem envio. */
export function visaoSemMudanca(e: EstadoDaVisita, salao: SalaoNaTela): VisaoRemarcacao {
  const b = base(e, salao);
  return {
    tela: 'conferencia',
    ...b,
    novo: { data: b.atual.data, itens: b.atual.itens.map((i) => ({ ...i, igual: true })) },
    igual: true,
    consulta: { data: b.atual.data, h: itensDaVisita(e.itens).map((i) => valorDoItem(i.profissionalId, i.inicio)) },
    envio: { revisao: e.revisao, itens: [] },
  };
}

/** Passo do fluxo público → tela 4.1, 4.2 ou 4.3; serviço que deixou de ser ofertável → só consulta. */
export function visaoDoPasso(e: EstadoDaVisita, salao: SalaoNaTela, v: VisaoDoPasso, mudou = false): VisaoRemarcacao {
  const visita = itensDaVisita(e.itens);
  const b = base(e, salao);
  const servicos = visita.map((i) => i.servicoNome);
  switch (v.passo) {
    case 'limitado':
      return { tela: 'limitado' };
    case 'servicos':
      return visaoSoConsulta(e, salao, 'oferta', mudou);
    case 'dia':
      return { tela: 'dia', ...b, mudou, servicos, faixa: v.faixa };
    case 'servico': {
      const item = visita[v.indice];
      // Dois ou mais serviços, no mesmo dia: o horário atual já vem marcado, se ainda for oferecido (web-design §4.2).
      const marcarAtual =
        visita.length > 1 &&
        v.preSelecionado === null &&
        v.aviso === null &&
        v.data === b.atual.data &&
        v.profissionais.some((p) => p.id === item.profissionalId && p.horarios.includes(item.inicio.toISOString()));
      return {
        tela: 'servico',
        ...b,
        servicos,
        indice: v.indice,
        data: v.data,
        escolhidos: v.escolhidos.map(itemNovo),
        pendentes: v.pendentes,
        profissionais: v.profissionais,
        opcoesDeFiltro: v.opcoesDeFiltro,
        filtro: v.filtro,
        preSelecionado: marcarAtual ? valorDoItem(item.profissionalId, item.inicio) : v.preSelecionado,
        alterando: v.alterando,
        vazio: v.vazio,
        aviso: v.aviso === 'servico_indisponivel' ? null : v.aviso,
        horarioPerdidoIso: v.horarioPerdidoIso,
        consulta: consultaSemServicos(v.consulta),
        faixa: v.faixa,
      };
    }
    case 'dados': {
      const valores = v.consulta.h ?? [];
      const igualNoIndice = visita.map((i, k) => valores[k] === valorDoItem(i.profissionalId, i.inicio));
      const igual = igualNoIndice.every(Boolean);
      return {
        tela: 'conferencia',
        ...b,
        novo: { data: v.data, itens: v.itens.map((i) => ({ ...itemNovo(i), igual: igualNoIndice[i.indice] })) },
        igual,
        consulta: consultaSemServicos(v.consulta),
        envio: { revisao: e.revisao, itens: igual ? [] : visita.map((i, k) => ({ itemId: i.id, valor: valores[k]! })) },
      };
    }
  }
}

/** Resposta do envio com horário tomado (web-design §4.7). */
export function visaoReescolha(e: EstadoDaVisita, salao: SalaoNaTela, r: Extract<ReescolhaDosItens, { resultado: 'reescolher' }>): VisaoRemarcacao {
  const abertos = new Set(r.itens.map((i) => i.indice));
  return {
    tela: 'reescolha',
    ...base(e, salao),
    data: r.data,
    mantidos: r.mantidos.map(itemNovo),
    itens: r.itens.map((i) => ({
      indice: i.indice,
      servicoNome: i.servicoNome,
      horarioAnteriorIso: i.horarioAnteriorIso,
      profissionalAnteriorNome: i.profissionalAnteriorNome,
      profissionais: i.profissionais,
    })),
    consulta: { data: r.data, h: (r.consulta.h ?? []).map((v, k) => (abertos.has(k) ? null : v)) },
  };
}
