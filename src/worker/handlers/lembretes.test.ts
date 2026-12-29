import { describe, expect, it, vi } from 'vitest';

import type { RepoMensagemSistema } from '@/server/repos/mensagem-sistema';

import { criarLembretes, lembretes } from './lembretes';
import type { ContextoJob } from './tipos';

const AGORA = new Date('2031-03-10T12:00:00Z');
const H = 3_600_000;

function montar(sinal = new AbortController().signal) {
  const log = vi.fn<ContextoJob['log']>();
  const ctx: ContextoJob = { id: 'j', fila: 'lembretes', tentativa: 1, tentativasMaximas: 5, agendadoPara: AGORA, sinal, log };
  const listar = vi.fn(async () => [] as { salaoId: string; reservaId: string }[]);
  return { ctx, log, listar, sistema: { listarCandidatasALembrete: listar } as unknown as RepoMensagemSistema };
}

describe('lembretes (D-056 L-1)', () => {
  it('fila exclusive a cada 5 min, com payload vazio', () => {
    expect(lembretes).toMatchObject({ fila: 'lembretes', politica: 'exclusive', cron: '*/5 * * * *' });
    expect(lembretes.validarPayload({})).toEqual({});
  });

  it('varre a janela da antecedência dada, até 500 reservas, e registra só contagens', async () => {
    const m = montar();
    await criarLembretes({ sistema: m.sistema, agora: () => AGORA, antecedenciaLembreteMs: () => 24 * H }).processar({}, m.ctx);
    expect(m.listar).toHaveBeenCalledExactlyOnceWith(
      { depoisDe: new Date(AGORA.getTime() + 21 * H), ate: new Date(AGORA.getTime() + 24 * H), carenciaMs: 27 * H },
      500,
    );
    expect(m.log).toHaveBeenCalledExactlyOnceWith('lembrete.varredura', { examinadas: 0, registradas: 0, ignoradas: 0, falhas: 0 });
  });

  it('sinal abortado: não toca nenhuma reserva', async () => {
    const m = montar(AbortSignal.abort());
    m.listar.mockResolvedValue([{ salaoId: 's', reservaId: 'r' }]);
    await criarLembretes({ sistema: m.sistema, agora: () => AGORA, antecedenciaLembreteMs: () => H }).processar({}, m.ctx);
    expect(m.log).toHaveBeenCalledExactlyOnceWith('lembrete.varredura', { examinadas: 0, registradas: 0, ignoradas: 0, falhas: 0 });
  });
});
