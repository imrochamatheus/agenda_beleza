import { remarcarVisita } from '@/server/reservas/remarcar-visita';
import type { DependenciasRemarcarVisita } from '@/server/reservas/remarcar-visita';

import type { DataCivil } from '../../../support/reservas';
import { AGORA, db, DIA, filaEspia, sp } from '../alteracao/apoio';
import type { Cenario } from '../alteracao/apoio';

// Apoio da remarcação da visita inteira (D-058 T-4), sobre o cenário das operações por item.

export type Alvo = { itemId: string; hora: string; data?: DataCivil; prof?: string };

/** Chama `remarcarVisita` com o contexto de sistema e a fila espiã. `prof` padrão = Ana. */
export function pedir(
  c: Cenario,
  reservaId: string,
  alvos: readonly Alvo[],
  o: { revisao?: number; agora?: Date; deps?: DependenciasRemarcarVisita } = {},
) {
  return remarcarVisita(
    c.ctxSistema,
    { reservaId, revisaoVista: o.revisao ?? 0, itens: alvos.map((a) => ({ itemId: a.itemId, profissionalId: a.prof ?? c.ana, inicio: sp(a.data ?? DIA, a.hora) })) },
    o.agora ?? AGORA,
    { enfileirar: filaEspia().enfileirar, ...o.deps },
  );
}

export const linhasDe = (reservaId: string) => db().reservaRemarcacaoCliente.findMany({ where: { reservaId }, orderBy: { revisao: 'asc' } });
