import { cache } from 'react';

import { decidirEstadoEfetivo } from '@/domain/assinatura';
import type { EstadoBruto, EstadoEfetivo } from '@/domain/assinatura';
import { repos } from '@/server/repos';
import { exigirLeituraDeAgenda } from '@/server/tenant/context';
import type { ContextoDeLeituraDeAgenda } from '@/server/tenant/context';

// Estado efetivo compartilhado por REQUISIÇÃO, só para RENDERIZAÇÃO (D-054 D-1): a faixa do plano e a tela
// inicial leem o mesmo salão na mesma página. A política e as ações continuam em `estadoEfetivoDoSalao`,
// que lê sempre o valor atual. O mapa vive no `cache` do React (uma instância por renderização RSC; fora
// dela cada chamada recebe um mapa novo, sem vazar entre requisições nem testes). Guarda o estado BRUTO por
// salão: `ctx` e `agora` são objetos diferentes em cada chamador e não serviriam de chave.
const memoria = cache(() => new Map<string, Promise<EstadoBruto>>());

export async function estadoEfetivoDaRequisicao(ctx: ContextoDeLeituraDeAgenda, agora: Date): Promise<EstadoEfetivo> {
  const salaoId = exigirLeituraDeAgenda(ctx);
  const mapa = memoria();
  let leitura = mapa.get(salaoId);
  if (leitura === undefined) {
    leitura = repos().assinaturas.lerEstadoBruto(ctx);
    mapa.set(salaoId, leitura);
  }
  return decidirEstadoEfetivo(await leitura, agora);
}
