import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { SituacaoMensagens } from '@/components/agenda/SituacaoMensagens';
import { PanelLayout } from '@/components/layout/PanelLayout';
import { ROTAS } from '@/config/navegacao';
import { siteConfig } from '@/lib/site';
import { rotuloDaMensagem } from '@/server/mensagens/rotulos';
import type { MensagemSituacao } from '@/server/mensagens/situacao-tipos';
import type { CanalMensagem, EstadoMensagem, TipoMensagem } from '@/server/mensagens/tipos';
import { vitrineHabilitada } from '@/server/env';

// Vitrine da situação das mensagens (D-043): todos os tipos × estados pelos MESMOS rótulos e componente do
// detalhe da reserva, sem banco. 404 sem VITRINE_COMPONENTES=true (exceto em next dev), lido na requisição.
// `?vista=vazia` mostra o estado sem mensagens. D-050: "substituída por alteração posterior" cobre remarcação,
// cancelamento de item e "cancelar todos" (a substituição é "pendente que deixou de ser vigente").
export const dynamic = 'force-dynamic';

const METADADOS: Metadata = {
  title: `Mensagens da reserva (demonstração) · ${siteConfig.name}`,
  robots: { index: false, follow: false },
};

export function generateMetadata(): Metadata {
  return vitrineHabilitada(process.env) ? METADADOS : {};
}

const TIPOS: TipoMensagem[] = ['confirmacao', 'remarcacao', 'cancelamento', 'convite_avaliacao', 'lembrete'];
const ESTADOS: EstadoMensagem[] = ['enviada', 'pendente', 'enviando', 'falhou', 'nao_enviada', 'cancelada_anonimizacao', 'substituida'];
const CODIGO: Partial<Record<TipoMensagem, Partial<Record<EstadoMensagem, string>>>> = {
  confirmacao: { nao_enviada: 'canal_desativado', falhou: 'resultado_incerto' },
  remarcacao: { nao_enviada: 'sem_email', falhou: 'email_invalido' },
  cancelamento: { nao_enviada: 'sem_consentimento', falhou: 'email_recusado' },
  convite_avaliacao: { nao_enviada: 'sem_consentimento', falhou: 'link_indisponivel' },
  lembrete: { nao_enviada: 'sem_consentimento_lembrete', falhou: 'resultado_incerto' },
};

function exemplo(
  id: string,
  e: { tipo: TipoMensagem; canal: CanalMensagem; estado: EstadoMensagem; erroCodigo: string | null },
): MensagemSituacao {
  const tentou = e.estado === 'enviada' || e.estado === 'falhou';
  return {
    id,
    estado: e.estado,
    ...rotuloDaMensagem({ ...e, revisao: e.tipo === 'remarcacao' ? 1 : 0 }),
    tentativas: e.estado === 'falhou' ? 3 : tentou ? 1 : 0,
    ultimaTentativaEm: tentou ? new Date('2026-11-23T02:35:00Z') : null,
  };
}

/** Confirmação por WhatsApp só existe em linhas antigas (D-056 C-1); no fim, os lembretes desviados pelo limite. */
function exemplos(): MensagemSituacao[] {
  return [
    ...TIPOS.flatMap((tipo) =>
      ESTADOS.map((estado) =>
        exemplo(`${tipo}-${estado}`, {
          tipo,
          canal: tipo === 'lembrete' || tipo === 'confirmacao' ? 'whatsapp' : 'email',
          estado,
          erroCodigo: CODIGO[tipo]?.[estado] ?? null,
        }),
      ),
    ),
    exemplo('lembrete-email', { tipo: 'lembrete', canal: 'email', estado: 'enviada', erroCodigo: null }),
    exemplo('lembrete-limite', { tipo: 'lembrete', canal: 'email', estado: 'nao_enviada', erroCodigo: 'limite_mensal' }),
  ];
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function DemonstracaoMensagensReserva({ searchParams }: Props) {
  if (!vitrineHabilitada(process.env)) notFound();
  const { vista } = await searchParams;
  return (
    <PanelLayout aviso={null} papel="gestor" nomeSalao="Salão Exemplo" caminhoAtual={ROTAS.agenda}>
      <h1>Mensagens da reserva</h1>
      <SituacaoMensagens mensagens={vista === 'vazia' ? [] : exemplos()} fuso="America/Sao_Paulo" />
    </PanelLayout>
  );
}
