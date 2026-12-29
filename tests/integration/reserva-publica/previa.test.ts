import type pg from 'pg';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { GET } from '@/app/(publico)/[slug]/previa.jpg/route';
import { criarEntregaDaPrevia, PRAZO_DA_FOTO_MS } from '@/server/divulgacao/previa';
import type { DepsDaPrevia } from '@/server/divulgacao/previa';
import { gerarPrevia } from '@/server/imagem/previa';
import { lerDadosDaPrevia } from '@/server/repos/publico';
import { obterPrisma } from '@/server/repos/db';
import { criarPublicoContext } from '@/server/tenant/context';

import { criarSalaoCompleto } from '../../support/factories';
import type { SalaoCompleto } from '../../support/factories';
import { webp } from '../../support/imagens';
import { conectar } from '../../support/sql';
import { inserirFoto } from '../fotos/apoio';
import { UUID_INEXISTENTE } from '../salao/apoio';

// D-052 CA-8, CA-9, CA-11 e §3.6: entrega da prévia com o PostgreSQL real e armazenamento injetado.

let c: pg.Client;
let foto: Uint8Array;
let s: SalaoCompleto;
let fotoId: string;
let aviso: ReturnType<typeof vi.spyOn>;

beforeAll(async () => {
  c = await conectar();
  foto = new Uint8Array(await webp());
});
afterAll(async () => {
  await c.end();
});
beforeEach(async () => {
  s = await criarSalaoCompleto();
  await inserirFoto(c, s.salaoId, { posicao: 2 });
  fotoId = (await inserirFoto(c, s.salaoId, { posicao: 1 })).id;
  aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const bytes = async (r: Response) => Buffer.from(await r.arrayBuffer());
const comFoto = { ler: async () => foto };
const entrega = (deps: DepsDaPrevia) => criarEntregaDaPrevia({ armazenamento: comFoto, ...deps });

describe('CA-8: imagem', () => {
  it('com foto: 200, JPEG 1200×630, cache de 1 h; lê a foto de menor posição; suspenso também recebe', async () => {
    await obterPrisma().salao.update({ where: { id: s.salaoId }, data: { suspensoManualEm: new Date() } });
    const ler = vi.fn(comFoto.ler);
    const r = await entrega({ armazenamento: { ler } })(s.slugAtual);
    expect(r.status).toBe(200);
    expect(Object.fromEntries(r.headers)).toMatchObject({
      'content-type': 'image/jpeg',
      'cache-control': 'public, max-age=3600',
      'x-content-type-options': 'nosniff',
    });
    const corpo = await bytes(r);
    expect(await sharp(corpo).metadata()).toMatchObject({ format: 'jpeg', width: 1200, height: 630 });
    const dados = await lerDadosDaPrevia(criarPublicoContext(s.salaoId, s.slugAtual));
    expect(dados).toEqual({ nome: s.nome, foto: { id: fotoId, chave: expect.any(String) } });
    expect(ler).toHaveBeenCalledExactlyOnceWith(dados.foto!.chave);
    expect(aviso).not.toHaveBeenCalled();
  });

  it('sem foto cadastrada: versão tipográfica com cache de 1 h, sem log', async () => {
    const vazio = await criarSalaoCompleto();
    const r = await entrega({})(vazio.slugAtual);
    expect([r.status, r.headers.get('cache-control')]).toEqual([200, 'public, max-age=3600']);
    expect((await bytes(r)).equals(await gerarPrevia(vazio.nome, null))).toBe(true);
    expect(aviso).not.toHaveBeenCalled();
  });
});

describe('CA-9: falha da foto', () => {
  const casos: [string, DepsDaPrevia['armazenamento']][] = [
    ['erro', { ler: async () => Promise.reject(new Error('segredo do provedor')) }],
    ['ausente', { ler: async () => null }],
    ['ilegivel', { ler: async () => new Uint8Array([1, 2, 3]) }],
    ['demora', { ler: () => new Promise(() => {}) }],
  ];
  it.each(casos)('%s: 200 com a versão tipográfica, cache curto e log só com ids; a próxima tentativa se recupera', async (motivo, armazenamento) => {
    if (motivo === 'demora') vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const ler = vi.fn(armazenamento!.ler);
    const servir = entrega({ armazenamento: { ler } });
    const pedido = servir(s.slugAtual);
    if (motivo === 'demora') {
      await vi.waitFor(() => expect(ler).toHaveBeenCalled());
      await vi.advanceTimersByTimeAsync(PRAZO_DA_FOTO_MS);
      vi.useRealTimers();
    }
    const r = await pedido;
    expect([r.status, r.headers.get('cache-control')]).toEqual([200, 'public, max-age=60']);
    expect((await bytes(r)).equals(await gerarPrevia(s.nome, null))).toBe(true);
    expect(aviso.mock.calls).toEqual([[JSON.stringify({ evento: 'previa.sem_foto', salaoId: s.salaoId, fotoId, motivo })]]);
    ler.mockImplementation(comFoto.ler);
    expect((await servir(s.slugAtual)).headers.get('cache-control')).toBe('public, max-age=3600');
  });
});

describe('§3.6: memória e fila', () => {
  it('10 pedidos iguais geram uma vez; trocar o nome ou a foto gera de novo', async () => {
    const gerar = vi.fn(async () => Buffer.from('x'));
    const servir = entrega({ gerar });
    const rs = await Promise.all(Array.from({ length: 10 }, () => servir(s.slugAtual)));
    expect(rs.every((r) => r.status === 200)).toBe(true);
    expect(gerar).toHaveBeenCalledTimes(1);
    await obterPrisma().salao.update({ where: { id: s.salaoId }, data: { nome: 'Outro Nome' } });
    await servir(s.slugAtual);
    expect(gerar).toHaveBeenLastCalledWith('Outro Nome', foto);
    await c.query('DELETE FROM salao_foto WHERE id = $1', [fotoId]);
    await servir(s.slugAtual);
    expect(gerar).toHaveBeenCalledTimes(3);
  });

  it('guarda as 50 imagens mais recentes', async () => {
    const gerar = vi.fn(async () => Buffer.from('x'));
    const servir = entrega({ gerar });
    const pedir = async (nome: string) => {
      await c.query('UPDATE salao SET nome = $2 WHERE id = $1', [s.salaoId, nome]);
      await servir(s.slugAtual);
    };
    for (let i = 0; i < 51; i += 1) await pedir(`Salão ${i}`);
    await pedir('Salão 50');
    expect(gerar).toHaveBeenCalledTimes(51);
    await pedir('Salão 0');
    expect(gerar).toHaveBeenCalledTimes(52);
  });

  it('uma geração por vez; com 20 na fila, 503 com Retry-After, e depois volta a atender', async () => {
    let soltar = () => {};
    const porta = new Promise<void>((ok) => (soltar = ok));
    let ativas = 0;
    let maximo = 0;
    const gerar = async () => {
      maximo = Math.max(maximo, (ativas += 1));
      await porta;
      ativas -= 1;
      return Buffer.from('x');
    };
    const servir = entrega({ gerar });
    const slugs: string[] = [];
    for (let i = 0; i < 22; i += 1) {
      const slug = `fila-${s.salaoId.slice(0, 8)}-${i}`;
      const { rows } = await c.query<{ id: string }>("INSERT INTO salao (nome, fuso) VALUES ($1, 'America/Sao_Paulo') RETURNING id::text AS id", [slug]);
      await c.query('INSERT INTO salao_slug (slug, salao_id, atual) VALUES ($1, $2, true)', [slug, rows[0].id]);
      slugs.push(slug);
    }
    const pedidos = slugs.map((x) => servir(x));
    const recusada = await Promise.race(pedidos);
    expect([recusada.status, recusada.headers.get('retry-after'), recusada.headers.get('cache-control')]).toEqual([503, '5', 'no-store']);
    soltar();
    const status = (await Promise.all(pedidos)).map((r) => r.status);
    expect(status.filter((x) => x === 200)).toHaveLength(21);
    expect(maximo).toBe(1);
    expect((await Promise.all(slugs.map((x) => servir(x)))).every((r) => r.status === 200)).toBe(true);
  });

  it('falha ao gerar a versão sem foto não é tratada como sucesso nem fica guardada', async () => {
    const gerar = vi.fn(async () => Buffer.from('x')).mockRejectedValueOnce(new Error('a')).mockRejectedValueOnce(new Error('b'));
    const servir = entrega({ gerar });
    await expect(servir(s.slugAtual)).rejects.toThrow('b');
    expect((await servir(s.slugAtual)).status).toBe(200);
  });
});

describe('CA-11: slug', () => {
  const pedir = (slug: string) => GET(new Request('http://localhost/x'), { params: Promise.resolve({ slug }) });
  it('histórico: 308 para a imagem do slug atual', async () => {
    const r = await pedir(s.slugHistorico);
    expect([r.status, r.headers.get('location')]).toEqual([308, `/${s.slugAtual}/previa.jpg`]);
  });
  it.each(['nao-existe-xyz', 'Maiuscula', 'painel', 'x'.repeat(61)])('%s: 404 sem cache', async (slug) => {
    const r = await pedir(slug);
    expect([r.status, r.headers.get('cache-control')]).toEqual([404, 'no-store']);
  });
  it('salão inexistente no repositório → NaoEncontrado', async () => {
    await expect(lerDadosDaPrevia(criarPublicoContext(UUID_INEXISTENTE, 'x'))).rejects.toMatchObject({ name: 'NaoEncontrado' });
  });
});
