import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { TelaRemarcar } from '@/app/(publico)/[slug]/remarcar/[token]/TelaRemarcar';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { ROTAS } from '@/config/navegacao';
import { siteConfig } from '@/lib/site';
import { vitrineHabilitada } from '@/server/env';
import type { ParametrosBrutos } from '@/server/reserva-publica/passos';

import { demonstrarRemarcacaoAcao } from './acoes';
import { comNomesLongos, visaoDaVitrine } from './demonstracao';

// Demonstração da remarcação pelo link para o E2E sem banco (D-058 web-design §9): o MESMO componente da página
// real. Um serviço, com os passos navegáveis; `?servicos=3`, `?telefone=nao`, `?nomes=longos` e `?vista=`
// (conferencia, sem-mudanca, sucesso, prazo, limite-diario, so-consulta, invalido, limitado, tomado,
// tomado-sem-horario, mudou, falha, semana-vazia). 404 sem VITRINE_COMPONENTES=true (exceto em next dev).
export const dynamic = 'force-dynamic';

const METADADOS: Metadata = { title: `Remarcar (demonstração) · ${siteConfig.name}`, robots: { index: false, follow: false } };

export function generateMetadata(): Metadata {
  return vitrineHabilitada(process.env) ? METADADOS : {};
}

export default async function DemonstracaoRemarcar({ searchParams }: { searchParams: Promise<ParametrosBrutos> }) {
  if (!vitrineHabilitada(process.env)) notFound();
  const params = await searchParams;
  const um = (nome: string) => (typeof params[nome] === 'string' ? params[nome] : undefined);
  const pronta = visaoDaVitrine({
    vista: um('vista'),
    servicos: um('servicos') === '3' ? 3 : 1,
    comTelefone: um('telefone') !== 'nao',
    params,
    agora: new Date(),
  });
  const visao = um('nomes') === 'longos' ? comNomesLongos(pronta) : pronta;
  const tela = <TelaRemarcar acao={demonstrarRemarcacaoAcao} base={ROTAS.devRemarcar} slug="demonstracao" token="demonstracao" visao={visao} />;
  return 'nomeSalao' in visao ? (
    <PublicLayout variante="salao" nomeSalao={visao.nomeSalao}>
      {tela}
    </PublicLayout>
  ) : (
    <PublicLayout>{tela}</PublicLayout>
  );
}
