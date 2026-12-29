import { repoMensagemSistema } from '@/server/repos/mensagem-sistema';
import type { RepoMensagemSistema } from '@/server/repos/mensagem-sistema';
import { emTransacao } from '@/server/repos/transacao';
import { contextoDeSistema } from '@/server/tenant/context';

import { LOTE_LEMBRETES } from './config';
import { enfileirarMensagens } from './enfileirar';
import type { DependenciasEnfileirar } from './enfileirar';
import { janelaDoLembrete } from './prazo-lembrete';
import { registrarMensagem } from './registrar';

export type ResumoLembretes = { examinadas: number; registradas: number; ignoradas: number; falhas: number };

export type DependenciasLembretes = {
  antecedenciaMs: number;
  sistema?: RepoMensagemSistema;
  enfileirar?: DependenciasEnfileirar['enfileirar'];
  log?: (evento: string, campos: Record<string, string | number>) => void;
  /** Encerramento do worker: interrompe entre uma reserva e a próxima. */
  sinal?: AbortSignal;
  /** SÓ TESTES (CA-11, CA-14): roda entre a listagem e a transação de cada reserva. */
  aposListar?: (reservaId: string) => Promise<void>;
};

const ORIGEM = 'worker-lembretes';

/**
 * Varredura dos lembretes (D-056 §3.3). A listagem é de sistema e só traz ids; cada reserva é reavaliada
 * com o MESMO SQL dentro da transação que registra (F-1) e a revisão gravada é a dessa reavaliação (D-2).
 * Sem trava na reserva: uma remarcação posterior deixa a mensagem obsoleta e o envio a encerra. A fila só
 * recebe depois do commit. Erro numa reserva vira log só com ids e não impede as demais.
 */
export async function varrerLembretes(agora: Date, deps: DependenciasLembretes): Promise<ResumoLembretes> {
  const sistema = deps.sistema ?? repoMensagemSistema();
  const janela = janelaDoLembrete(agora, deps.antecedenciaMs);
  const candidatas = await sistema.listarCandidatasALembrete(janela, LOTE_LEMBRETES);
  const resumo: ResumoLembretes = { examinadas: 0, registradas: 0, ignoradas: 0, falhas: 0 };

  for (const { salaoId, reservaId } of candidatas) {
    if (deps.sinal?.aborted) break;
    resumo.examinadas++;
    try {
      await deps.aposListar?.(reservaId);
      const registro = await emTransacao(async (r) => {
        const ctx = contextoDeSistema(salaoId, ORIGEM);
        const revisao = await r.mensagens.revisaoParaLembrete(ctx, reservaId, janela);
        return revisao === null ? null : registrarMensagem(ctx, { reservaId, tipo: 'lembrete', revisao }, agora, r);
      });
      if (registro === null || !registro.criada) {
        resumo.ignoradas++;
        continue;
      }
      resumo.registradas++;
      await enfileirarMensagens([registro], { enfileirar: deps.enfileirar });
    } catch {
      // A causa pode citar dado pessoal: o log leva só os ids (RN-1, RN-13).
      resumo.falhas++;
      deps.log?.('lembrete.registro_falhou', { salaoId, reservaId });
    }
  }

  deps.log?.('lembrete.varredura', resumo);
  return resumo;
}
