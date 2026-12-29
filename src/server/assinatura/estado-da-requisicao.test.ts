import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { EstadoBruto } from '@/domain/assinatura';
import { criarTenantContext } from '@/server/tenant/context';

// D-054 D-1 / R-1: o `cache` real só memoriza dentro de uma renderização RSC, que o Vitest não executa.
// Aqui `cache` é trocado por uma memória por "requisição" (`novaRequisicao`), e `lerEstadoBruto` conta
// as leituras (unitário puro: nenhuma asserção depende de banco). O build real é conferido na T-6.
const m = vi.hoisted(() => ({ geracao: 0, ler: vi.fn() }));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  cache: <T>(fn: () => T) => {
    let da = -1;
    let valor: T;
    return () => {
      if (da !== m.geracao) {
        da = m.geracao;
        valor = fn();
      }
      return valor;
    };
  },
}));
vi.mock('@/server/repos', () => ({ repos: () => ({ assinaturas: { lerEstadoBruto: m.ler } }) }));

const { estadoEfetivoDaRequisicao } = await import('./estado-da-requisicao');

const ctx = (salaoId: string) =>
  criarTenantContext({ usuarioId: '00000000-0000-4000-8000-000000000001', papel: 'gestor', salaoId, profissionalId: null });
const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const ATE = new Date('2026-12-10T00:00:00Z');
const cancelada: EstadoBruto = { suspensoManualEm: null, assinatura: { estado: 'cancelada', carenciaAte: null, acessoAte: ATE } };

beforeEach(() => {
  m.geracao += 1;
  m.ler.mockReset();
  m.ler.mockResolvedValue(cancelada);
});

describe('estadoEfetivoDaRequisicao', () => {
  it('uma leitura por salão na requisição, com contextos distintos; cada chamador aplica o próprio agora', async () => {
    const [antes, depois] = await Promise.all([
      estadoEfetivoDaRequisicao(ctx(A), new Date('2026-12-01T00:00:00Z')),
      estadoEfetivoDaRequisicao(ctx(A), new Date('2026-12-11T00:00:00Z')),
    ]);
    expect(m.ler).toHaveBeenCalledTimes(1);
    expect(antes.estado).toBe('cancelada');
    expect(depois.estado).toBe('encerrada');
  });

  it('outro salão e outra requisição leem de novo', async () => {
    const agora = new Date('2026-12-01T00:00:00Z');
    m.ler.mockImplementation(async (c: { salaoId: string }) =>
      c.salaoId === A ? cancelada : { suspensoManualEm: agora, assinatura: null },
    );
    expect((await estadoEfetivoDaRequisicao(ctx(A), agora)).estado).toBe('cancelada');
    expect((await estadoEfetivoDaRequisicao(ctx(B), agora)).estado).toBe('manual');
    expect(m.ler).toHaveBeenCalledTimes(2);
    m.geracao += 1;
    await estadoEfetivoDaRequisicao(ctx(A), agora);
    expect(m.ler).toHaveBeenCalledTimes(3);
  });

  it('a falha chega aos dois chamadores com uma só leitura; contexto forjado é recusado sem ler', async () => {
    m.ler.mockRejectedValue(new Error('banco fora'));
    const r = await Promise.allSettled([estadoEfetivoDaRequisicao(ctx(A), ATE), estadoEfetivoDaRequisicao(ctx(A), ATE)]);
    expect(r.map((x) => x.status)).toEqual(['rejected', 'rejected']);
    expect(m.ler).toHaveBeenCalledTimes(1);
    await expect(estadoEfetivoDaRequisicao({ tipo: 'tenant', salaoId: A } as never, ATE)).rejects.toThrow();
    expect(m.ler).toHaveBeenCalledTimes(1);
  });
});
