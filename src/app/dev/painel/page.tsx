import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { montarInicio } from '@/app/painel/_inicio/montagem';
import { TelaInicial } from '@/app/painel/_inicio/TelaInicial';
import { FaixaDoPlano } from '@/components/layout/FaixaDoPlano';
import { PanelLayout } from '@/components/layout/PanelLayout';
import { ROTAS } from '@/config/navegacao';
import { siteConfig } from '@/lib/site';
import { avisoDoPlano } from '@/server/assinatura/aviso';
import { vitrineHabilitada } from '@/server/env';

import { demonstrar, ehVista, FUSO, NOME_SALAO, ROTAS_DEMONSTRACAO } from './demonstracao';

// Demonstração da tela inicial do painel para o E2E sem banco (D-054 §4): os MESMOS componentes e as mesmas
// funções puras da página real, com dados em memória e relógio fixo. `?vista=` escolhe a situação (padrão
// `pronto`); valor desconhecido ou repetido → 404. 404 sem VITRINE_COMPONENTES=true (exceto em next dev),
// lido na requisição, antes de qualquer parâmetro.
export const dynamic = 'force-dynamic';

const METADADOS: Metadata = {
  title: `Painel (demonstração) · ${siteConfig.name}`,
  robots: { index: false, follow: false },
};

/** Metadados só com a vitrine habilitada (D-009 DEF-2). */
export function generateMetadata(): Metadata {
  return vitrineHabilitada(process.env) ? METADADOS : {};
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function DemonstracaoPainel({ searchParams }: Props) {
  if (!vitrineHabilitada(process.env)) notFound();
  const { vista = 'pronto' } = await searchParams;
  if (!ehVista(vista)) notFound();
  const { dados, papel, nomeUsuario, appUrl } = demonstrar(vista);
  const aviso = dados.estado === null ? null : avisoDoPlano(dados.estado, papel, FUSO);
  return (
    <PanelLayout
      aviso={aviso === null ? null : <FaixaDoPlano aviso={aviso} />}
      papel={papel}
      nomeSalao={NOME_SALAO}
      caminhoAtual={ROTAS.painel}
    >
      <TelaInicial modelo={montarInicio(dados, { nomeUsuario, appUrl, rotas: ROTAS_DEMONSTRACAO })} />
    </PanelLayout>
  );
}
