import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { ConteudoDaAssinatura } from '@/app/painel/assinatura/ConteudoDaAssinatura';
import type { EstadoAcaoAssinatura } from '@/app/painel/assinatura/estado';
import { PanelLayout } from '@/components/layout/PanelLayout';
import { PRECO_MENSAL_CENTAVOS, PROMOCAO } from '@/config/plano';
import { ROTAS } from '@/config/navegacao';
import type { SituacaoOperacional, ValorContratado } from '@/domain/assinatura';
import { siteConfig } from '@/lib/site';
import { mensagemDeCancelar } from '@/server/assinatura/cancelar-tipos';
import type { ResultadoCancelar } from '@/server/assinatura/cancelar-tipos';
import { descreverPlano } from '@/server/assinatura/plano-texto';
import { LIMITE_PAGAMENTOS, acoesDoEstado } from '@/server/assinatura/tela-tipos';
import type { DatasDaTela, PagamentoDaTela, TelaAssinatura } from '@/server/assinatura/tela-tipos';
import { vitrineHabilitada } from '@/server/env';

import { demonstrarAssinarAcao, demonstrarCancelarAcao, demonstrarRegularizarAcao } from './acoes';

// Demonstração da assinatura para o E2E sem banco (D-040, D-042): os MESMOS componentes da página real, com
// o estado escolhido por `?situacao=` (os 9), `?preco=` (o valor contratado, D-055),
// `?cancelar=1` (etapa 2), `?resultado=` e `?historico=` (0 a 12)
// e ações que não chamam provedor. 404 sem VITRINE_COMPONENTES=true (exceto em next dev), lido na
// requisição, antes de qualquer parâmetro.
export const dynamic = 'force-dynamic';

const METADADOS: Metadata = {
  title: `Assinatura (demonstração) · ${siteConfig.name}`,
  robots: { index: false, follow: false },
};

export function generateMetadata(): Metadata {
  return vitrineHabilitada(process.env) ? METADADOS : {};
}

const SITUACOES: readonly SituacaoOperacional[] = [
  'sem_assinatura', 'pendente', 'em_teste', 'ativa', 'em_carencia', 'suspensa', 'cancelada', 'encerrada', 'manual',
];

const FUSO = 'America/Sao_Paulo';
// 23:30 locais de 20/06 (virada de dia: em UTC já é 21/06), para a vitrine também provar o fuso.
const DATA_EXEMPLO = new Date('2027-06-21T02:30:00Z');
const DIA_MS = 86_400_000;

/** Cenários de preço (D-055 RN-19), com relógio fixo. `data` é a data que o estado mostra. */
type Cenario = { agora: Date; data: Date; valor: ValorContratado };

const FIM_DO_TESTE = new Date('2027-05-21T02:30:00Z');
const NOVO_VALOR = { valorCentavos: PRECO_MENSAL_CENTAVOS, em: new Date('2028-05-21T02:30:00Z') };
const PROMOCIONAL: ValorContratado = {
  valorCentavos: PROMOCAO.precoMensalCentavos,
  promocao: { valorCentavos: PROMOCAO.precoMensalCentavos, meses: PROMOCAO.meses },
  reajuste: null,
  testeFimEm: FIM_DO_TESTE,
};
const AVISADO: ValorContratado = { ...PROMOCIONAL, reajuste: NOVO_VALOR };
const DEPOIS = { agora: new Date('2028-05-25T12:00:00Z'), data: new Date('2028-06-21T02:30:00Z') };

const CENARIOS: Readonly<Record<string, Cenario>> = {
  promocao: { agora: new Date('2027-02-10T12:00:00Z'), data: DATA_EXEMPLO, valor: PROMOCIONAL },
  avisada: { agora: new Date('2028-04-20T12:00:00Z'), data: NOVO_VALOR.em, valor: AVISADO },
  vencida: { ...DEPOIS, valor: AVISADO },
  aplicada: { ...DEPOIS, valor: { ...AVISADO, valorCentavos: NOVO_VALOR.valorCentavos } },
  cheio: {
    agora: new Date('2027-03-10T12:00:00Z'),
    data: DATA_EXEMPLO,
    valor: { ...PROMOCIONAL, valorCentavos: PRECO_MENSAL_CENTAVOS, promocao: null },
  },
};

function datasDoEstado(estado: SituacaoOperacional, data: Date): DatasDaTela {
  switch (estado) {
    case 'em_teste':
      return { testeFimEm: data };
    case 'ativa':
      return { periodoPagoAte: data };
    case 'em_carencia':
      return { carenciaAte: data };
    case 'cancelada':
      return { acessoAte: data };
    default:
      return {};
  }
}

const RESULTADOS: Record<string, ResultadoCancelar> = {
  cancelada: { resultado: 'cancelada', para: 'cancelada', acessoAte: DATA_EXEMPLO, fuso: FUSO },
  encerrada: { resultado: 'cancelada', para: 'encerrada', acessoAte: null, fuso: FUSO },
  ja_cancelada: { resultado: 'ja_cancelada', acessoAte: DATA_EXEMPLO, fuso: FUSO },
  mudou: { resultado: 'mudou' },
  erro: { resultado: 'provedor_indisponivel' },
};

function pagamentos(n: number, c: Cenario): PagamentoDaTela[] {
  return Array.from({ length: n }, (_, i) => ({
    data: new Date(c.data.getTime() - (i + 1) * 30 * DIA_MS),
    valorCentavos: c.valor.promocao?.valorCentavos ?? c.valor.valorCentavos,
    situacao: i === 1 ? 'recusado' : 'aprovado',
  }));
}

const um = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function DemonstracaoAssinatura({ searchParams }: Props) {
  if (!vitrineHabilitada(process.env)) notFound();
  const q = await searchParams;
  const pedido = um(q.situacao);
  const estado = SITUACOES.find((s) => s === pedido) ?? 'sem_assinatura';
  const acoes = acoesDoEstado(estado);
  const pedidoPreco = um(q.preco);
  const preco = pedidoPreco !== undefined && Object.hasOwn(CENARIOS, pedidoPreco) ? pedidoPreco : 'promocao';
  const cenario = CENARIOS[preco];
  const valor = estado === 'em_teste' ? { ...cenario.valor, testeFimEm: cenario.data } : cenario.valor;
  const n = Number(um(q.historico));
  const quantos =
    Number.isInteger(n) && n >= 0 && n <= LIMITE_PAGAMENTOS ? n : ['sem_assinatura', 'pendente', 'em_teste'].includes(estado) ? 0 : 3;
  const tela: TelaAssinatura = {
    estado,
    estadoReal: estado === 'sem_assinatura' || estado === 'manual' ? null : estado,
    fuso: FUSO,
    plano: descreverPlano(estado === 'manual' ? 'ativa' : estado, valor, FUSO, cenario.agora),
    datas: datasDoEstado(estado, cenario.data),
    acoes,
    pagamentos: pagamentos(quantos, cenario),
  };
  const pedidoResultado = um(q.resultado);
  const resultado = pedidoResultado === undefined ? undefined : RESULTADOS[pedidoResultado];
  const resultadoInicial: EstadoAcaoAssinatura | undefined =
    resultado === undefined
      ? undefined
      : { mensagem: mensagemDeCancelar(resultado).texto, variante: mensagemDeCancelar(resultado).variante, em: 1 };
  const base = `${ROTAS.devAssinatura}?situacao=${estado}${pedidoPreco !== undefined ? `&preco=${preco}` : ''}`;
  return (
    <PanelLayout aviso={null} papel="gestor" nomeSalao="Salão de demonstração" caminhoAtual={ROTAS.assinatura}>
      <ConteudoDaAssinatura
        tela={tela}
        acoes={{ assinar: demonstrarAssinarAcao, regularizar: demonstrarRegularizarAcao, cancelar: demonstrarCancelarAcao }}
        confirmando={um(q.cancelar) === '1'}
        hrefCancelar={`${base}&cancelar=1${q.historico !== undefined ? `&historico=${quantos}` : ''}`}
        hrefManter={`${base}${q.historico !== undefined ? `&historico=${quantos}` : ''}`}
        {...(resultadoInicial ? { resultadoInicial } : {})}
      />
    </PanelLayout>
  );
}
