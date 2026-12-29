import type { Metadata } from 'next';

import { PanelLayout } from '@/components/layout/PanelLayout';
import { ROTAS } from '@/config/navegacao';
import { exigirAcessoAoPainel } from '@/server/auth/pagina';
import { lerInicio } from '@/server/painel/leitura';
import { buscarIdentidadeDoPainel } from '@/server/repos/usuario';

import { AcessoNegado } from './_componentes/AcessoNegado';
import { AreaUsuario } from './_componentes/AreaUsuario';
import { montarInicio } from './_inicio/montagem';
import type { RotasDoInicio } from './_inicio/montagem';
import { TelaInicial } from './_inicio/TelaInicial';

export const metadata: Metadata = { title: 'Painel', robots: { index: false } };

const ROTAS_REAIS: RotasDoInicio = { agenda: ROTAS.agenda, novaReserva: ROTAS.novaReserva, reserva: ROTAS.agendaReserva };

/**
 * Tela inicial do painel (D-054): o dia de trabalho e, para o gestor, o que falta para receber reservas e o
 * endereço da página do salão. Papel e salão vêm da sessão no servidor; nenhum parâmetro de URL é lido (RN-1).
 * Somente leitura. `APP_URL` é lida direto do ambiente: inválida ou ausente, o endereço sai relativo (D-6).
 */
export default async function PaginaPainel() {
  const acesso = await exigirAcessoAoPainel(ROTAS.painel);
  if (acesso.tipo === 'negado') {
    return <AcessoNegado />;
  }
  const { nomeUsuario, nomeSalao } = await buscarIdentidadeDoPainel(acesso.ctx);
  const dados = await lerInicio(acesso.ctx, new Date());
  return (
    <PanelLayout
      papel={acesso.ctx.papel}
      nomeSalao={nomeSalao}
      caminhoAtual={ROTAS.painel}
      areaUsuario={<AreaUsuario nome={nomeUsuario} />}
    >
      <TelaInicial modelo={montarInicio(dados, { nomeUsuario, appUrl: process.env.APP_URL, rotas: ROTAS_REAIS })} />
    </PanelLayout>
  );
}
