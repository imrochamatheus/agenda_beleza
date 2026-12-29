import type pg from 'pg';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { GET as previaPublica } from '@/app/(publico)/[slug]/previa.jpg/route';
import { GET } from '@/app/api/painel/qr/[formato]/route';
import { trocarSlugAcao } from '@/app/painel/configuracoes/acoes';
import { estadoSlugInicial } from '@/app/painel/configuracoes/estado';
import PaginaConfiguracoes from '@/app/painel/configuracoes/page';
import { gerarQrSvg } from '@/server/qr';
import { lerDivulgacao, ROTULO_QR } from '@/server/salao/divulgacao';

import { criarSessao, criarSuperAdmin } from '../../support/auth';
import { criarDoisSaloes, criarSalaoCompleto } from '../../support/factories';
import type { SalaoCompleto } from '../../support/factories';
import { definirAssinatura } from '../../support/reserva-publica';
import { conectar } from '../../support/sql';

import { ctxDoProfissional } from './apoio';

// D-052 CA-24, CA-25 e RN-26: QR do salão da sessão, troca de slug e aviso, com sessões reais.

const estadoNext = vi.hoisted(() => ({ cookie: undefined as string | undefined }));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (nome: string) => (nome === 'ab_sessao' && estadoNext.cookie !== undefined ? { name: nome, value: estadoNext.cookie } : undefined),
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));

let c: pg.Client;
let a: SalaoCompleto;
let b: SalaoCompleto;
beforeAll(async () => {
  c = await conectar();
  ({ a, b } = await criarDoisSaloes());
});
afterAll(async () => {
  await c.end();
});
beforeEach(() => {
  estadoNext.cookie = undefined;
  vi.stubEnv('APP_URL', 'https://exemplo.test');
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const entrarComo = async (usuarioId: string) => {
  estadoNext.cookie = (await criarSessao(usuarioId)).token;
};
const baixar = (formato: string, q = '') =>
  GET(new Request(`http://localhost/api/painel/qr/${formato}${q}`), { params: Promise.resolve({ formato }) });
const svgDo = (slug: string) => gerarQrSvg(`https://exemplo.test/${slug}`, ROTULO_QR);
const semXmlns = async (r: Response) => (await r.text()).replace(' xmlns="http://www.w3.org/2000/svg"', '');

describe('CA-25: acesso ao QR', () => {
  it('sem sessão 401; profissional e super admin 403; formato desconhecido 404; sem corpo', async () => {
    expect((await baixar('png')).status).toBe(401);
    await entrarComo(a.profissional.usuarioId);
    const negado = await baixar('svg');
    expect([negado.status, await negado.text()]).toEqual([403, '']);
    estadoNext.cookie = (await criarSuperAdmin({ totpVerificado: true })).credencial?.token;
    expect((await baixar('png')).status).toBe(403);
    await entrarComo(a.gestor.usuarioId);
    expect((await baixar('gif')).status).toBe(404);
  });

  it('o gestor de A só obtém o QR de A, mesmo enviando o slug e o id de B', async () => {
    await entrarComo(a.gestor.usuarioId);
    const r = await baixar('svg', `?slug=${b.slugAtual}&salaoId=${b.salaoId}`);
    expect([r.status, r.headers.get('content-disposition')]).toEqual([200, `attachment; filename="qr-${a.slugAtual}.svg"`]);
    expect(await semXmlns(r)).toBe(svgDo(a.slugAtual));
  });

  it('salão suspenso baixa; o serviço recusa o profissional', async () => {
    const s = await criarSalaoCompleto();
    await definirAssinatura(s.salaoId, 'suspensa');
    await entrarComo(s.gestor.usuarioId);
    const r = await baixar('png');
    expect([r.status, r.headers.get('content-type')]).toEqual([200, 'image/png']);
    await expect(lerDivulgacao(ctxDoProfissional(a), a.slugAtual, new Date())).rejects.toMatchObject({ status: 403 });
  });
});

describe('CA-24 e RN-26: página de configurações', () => {
  const pagina = async () => renderToStaticMarkup(await PaginaConfiguracoes());

  it('link e QR do endereço atual; depois da troca, os do novo, e a imagem do antigo leva à atual', async () => {
    const s = await criarSalaoCompleto();
    await entrarComo(s.gestor.usuarioId);
    const antes = await pagina();
    expect(antes).toContain(`href="https://exemplo.test/${s.slugAtual}"`);
    expect(antes).toContain(svgDo(s.slugAtual));
    expect(antes).not.toContain('não está aceitando reservas');
    const novo = `${s.slugAtual}-novo`;
    const fd = new FormData();
    fd.set('slug', novo);
    expect((await trocarSlugAcao(estadoSlugInicial(), fd)).sucesso).not.toBeNull();
    const depois = await pagina();
    expect(depois).toContain(`href="https://exemplo.test/${novo}"`);
    expect(depois).toContain(svgDo(novo));
    expect(depois).not.toContain(`href="https://exemplo.test/${s.slugAtual}"`);
    expect(depois).toContain('o endereço antigo leva ao novo');
    expect((await baixar('svg')).headers.get('content-disposition')).toContain(`qr-${novo}.svg`);
    const r = await previaPublica(new Request('http://localhost/x'), { params: Promise.resolve({ slug: s.slugAtual }) });
    expect([r.status, r.headers.get('location')]).toEqual([308, `/${novo}/previa.jpg`]);
  });

  it('agendamento indisponível: aviso, com link e downloads ativos', async () => {
    const s = await criarSalaoCompleto();
    await c.query('UPDATE servico SET ativo = false WHERE salao_id = $1', [s.salaoId]);
    await entrarComo(s.gestor.usuarioId);
    const html = await pagina();
    expect(html).toContain('sua página não está aceitando reservas');
    expect(html).toContain('href="/api/painel/qr/png"');
    expect(html).toContain(`href="https://exemplo.test/${s.slugAtual}"`);
  });
});
