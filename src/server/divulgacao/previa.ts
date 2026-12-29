// Entrega da imagem de prévia `/{slug}/previa.jpg` (D-052 §3.6). Pública, sem cota por IP e sem filtro de suspensão.
import { ROTAS } from '@/config/navegacao';
import { gerarPrevia } from '@/server/imagem/previa';
import { criarSemaforo, FilaCheia } from '@/server/imagem/semaforo';
import type { PortaArmazenamento } from '@/server/integrations/armazenamento/port';
import { integracoes } from '@/server/integrations/registry';
import { lerDadosDaPrevia, resolverSalaoPorSlug } from '@/server/repos/publico';
import type { DadosDaPrevia } from '@/server/repos/publico';
import { slugPlausivel } from '@/server/reserva-publica/passos';
import { NaoEncontrado } from '@/server/tenant/erros';

const LIMITE_DO_CACHE = 50;
const FILA_MAX = 20;
export const PRAZO_DA_FOTO_MS = 3_000;

type Motivo = 'ausente' | 'demora' | 'erro' | 'ilegivel';
type Previa = { bytes: Buffer; semFotoPor: Motivo | null };

export type DepsDaPrevia = {
  armazenamento?: Pick<PortaArmazenamento, 'ler'>;
  gerar?: typeof gerarPrevia;
};

const erro = (status: number, extras: Record<string, string> = {}) =>
  new Response(null, { status, headers: { 'cache-control': 'no-store', ...extras } });

/** Uma entrega por processo: guarda a fila (uma geração por vez) e as últimas imagens. */
export function criarEntregaDaPrevia(deps: DepsDaPrevia = {}): (slug: string) => Promise<Response> {
  const gerar = deps.gerar ?? gerarPrevia;
  const semaforo = criarSemaforo(1, FILA_MAX);
  /** LRU de PROMESSAS: pedidos iguais simultâneos geram uma vez. Trocar o nome ou a foto muda a chave. */
  const cache = new Map<string, Promise<Previa>>();

  async function lerFoto(chave: string): Promise<Uint8Array | Motivo> {
    let temporizador: NodeJS.Timeout | undefined;
    const prazo = new Promise<Motivo>((ok) => {
      temporizador = setTimeout(() => ok('demora'), PRAZO_DA_FOTO_MS);
    });
    try {
      const leitura = (deps.armazenamento ?? integracoes().armazenamento).ler(chave);
      return (await Promise.race([leitura, prazo])) ?? 'ausente';
    } catch {
      return 'erro';
    } finally {
      clearTimeout(temporizador);
    }
  }

  async function montar(salaoId: string, { nome, foto }: DadosDaPrevia): Promise<Previa> {
    const lida = foto === null ? null : await lerFoto(foto.chave);
    const bytes = lida instanceof Uint8Array ? lida : null;
    const previa = await semaforo.executar(async (): Promise<Previa> => {
      if (bytes !== null) {
        try {
          return { bytes: await gerar(nome, bytes), semFotoPor: null };
        } catch {
          return { bytes: await gerar(nome, null), semFotoPor: 'ilegivel' };
        }
      }
      return { bytes: await gerar(nome, null), semFotoPor: typeof lida === 'string' ? lida : null };
    });
    if (previa.semFotoPor !== null) {
      console.warn(JSON.stringify({ evento: 'previa.sem_foto', salaoId, fotoId: foto?.id, motivo: previa.semFotoPor }));
    }
    return previa;
  }

  function obter(salaoId: string, dados: DadosDaPrevia): Promise<Previa> {
    const chave = JSON.stringify([dados.nome, dados.foto?.id ?? null]);
    const guardada = cache.get(chave);
    const promessa = guardada ?? montar(salaoId, dados);
    // Reinserir põe a entrada no fim (mais recente) do Map.
    cache.delete(chave);
    cache.set(chave, promessa);
    if (guardada === undefined) {
      const esquecer = () => {
        if (cache.get(chave) === promessa) cache.delete(chave);
      };
      // Falha ou versão sem a foto não fica: a próxima geração tenta de novo.
      promessa.then((p) => p.semFotoPor !== null && esquecer(), esquecer);
      if (cache.size > LIMITE_DO_CACHE) cache.delete(cache.keys().next().value!);
    }
    return promessa;
  }

  return async function servirPrevia(slug) {
    if (!slugPlausivel(slug)) return erro(404);
    try {
      const { contexto, historico, slugAtual } = await resolverSalaoPorSlug(slug);
      if (historico) {
        return new Response(null, { status: 308, headers: { location: ROTAS.previa(slugAtual), 'cache-control': 'public, max-age=3600' } });
      }
      const { bytes, semFotoPor } = await obter(contexto.salaoId, await lerDadosDaPrevia(contexto));
      return new Response(new Uint8Array(bytes), {
        headers: {
          'content-type': 'image/jpeg',
          'content-length': String(bytes.length),
          'cache-control': `public, max-age=${semFotoPor === null ? 3600 : 60}`,
          'x-content-type-options': 'nosniff',
        },
      });
    } catch (e) {
      if (e instanceof NaoEncontrado) return erro(404);
      if (e instanceof FilaCheia) return erro(503, { 'retry-after': '5' });
      throw e;
    }
  };
}

export const servirPrevia = criarEntregaDaPrevia();
