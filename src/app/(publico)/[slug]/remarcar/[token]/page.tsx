import type { Metadata } from 'next';
import { headers } from 'next/headers';

import { PublicLayout } from '@/components/layout/PublicLayout';
import { ROTAS } from '@/config/navegacao';
import { configDaProtecao } from '@/server/protecao/config';
import { extrairIp } from '@/server/protecao/ip';
import { abrirRemarcacao } from '@/server/remarcacao-publica/servico';
import { TEXTOS_REMARCACAO } from '@/server/remarcacao-publica/tipos';
import type { ParametrosBrutos } from '@/server/reserva-publica/passos';

import { remarcarAcao } from './acoes';
import { TelaRemarcar } from './TelaRemarcar';

// D-058: remarcar pelo link individual. O token está no caminho; os cabeçalhos (referrer, no-store, noindex)
// vêm do next.config.ts. Nunca dá 404: toda recusa responde o mesmo corpo, no layout da plataforma.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: TEXTOS_REMARCACAO.tituloAba, robots: { index: false, follow: false } };

type Props = { params: Promise<{ slug: string; token: string }>; searchParams: Promise<ParametrosBrutos> };

export default async function PaginaRemarcar({ params, searchParams }: Props) {
  const { slug, token } = await params;
  const ip = extrairIp(await headers(), configDaProtecao().proxyHops);
  const pagina = await abrirRemarcacao({ slug, token, params: await searchParams, ip }, new Date());
  const tela = (
    <TelaRemarcar
      acao={remarcarAcao}
      base={pagina.token === '' ? '' : ROTAS.remarcar(pagina.slug, pagina.token)}
      slug={pagina.slug}
      token={pagina.token}
      visao={pagina.visao}
    />
  );
  return 'nomeSalao' in pagina.visao ? (
    <PublicLayout variante="salao" nomeSalao={pagina.visao.nomeSalao}>
      {tela}
    </PublicLayout>
  ) : (
    <PublicLayout>{tela}</PublicLayout>
  );
}
