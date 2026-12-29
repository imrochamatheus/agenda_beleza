import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PaginaRemarcar, { metadata } from '@/app/(publico)/[slug]/remarcar/[token]/page';
import { remarcarAcao } from '@/app/(publico)/[slug]/remarcar/[token]/acoes';
import { enviarAvisoDeRemarcacao } from '@/server/remarcacao-publica/aviso';
import { criarEmailSimulado } from '@/server/integrations/email/simulado';

import nextConfig from '../../../next.config';
import { AGORA, criarCenario, criarComItens, db, reservaDe } from '../reservas/alteracao/apoio';
import { linhasDe } from '../reservas/visita/apoio';

import { abrir, acessoDe, camposDe, chave, valor } from './apoio';

// D-058 T-7: casca Next da rota, com PostgreSQL real (só next/headers e o relógio são substituídos).

const estadoNext = vi.hoisted(() => ({ xff: '' }));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-forwarded-for': estadoNext.xff }) }));

let seq = 0;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: AGORA });
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
  estadoNext.xff = `198.51.100.${(seq += 1)}`;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const D3 = { ano: 2026, mes: 12, dia: 3 };
const renderizar = async (slug: string, token: string, q: Record<string, string> = {}) =>
  renderToStaticMarkup(await PaginaRemarcar({ params: Promise.resolve({ slug, token }), searchParams: Promise.resolve(q) }));
function formulario(campos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
}

describe('página e ação', () => {
  it('abre com o nome do salão, sem dado da pessoa, e confirma pela ação; a fila fora do ar não atrapalha', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const c = await criarCenario();
    const { id } = await criarComItens(c, [{ hora: '10:00' }]);
    const a = await acessoDe(c, id);
    const html = await renderizar(a.slug, a.token);
    expect(html).toContain(c.s.nome);
    expect(html).toContain('Seu agendamento');
    const pessoa = await db().cliente.findUniqueOrThrow({ where: { id: (await reservaDe(id)).clienteId } });
    expect(html).not.toContain(pessoa.nome);
    expect(html).not.toContain(pessoa.telefoneE164!.slice(3));
    expect(metadata).toMatchObject({ title: 'Remarcar horário', robots: { index: false, follow: false } });

    const q = { data: chave(D3), h0: valor(c.ana, '15:00', D3) };
    expect(await renderizar(a.slug, a.token, q)).toContain(`name="token" value="${a.token}"`);
    const v = await remarcarAcao(null, formulario({ ...a, ...camposDe(await abrir(c, id, q)) }));
    expect(v).toMatchObject({ tela: 'sucesso', atual: { data: chave(D3) } });
    expect(await linhasDe(id)).toHaveLength(1);
  });

  it('link ruim: o mesmo corpo, no layout da plataforma e sem o token; a cota do IP vale para a página', async () => {
    const c = await criarCenario();
    const { id } = await criarComItens(c, [{ hora: '10:00' }]);
    const a = await acessoDe(c, id);
    const corpos = new Set<string>();
    for (const [slug, token] of [[a.slug, 'curto'], [a.slug, 'a'.repeat(64)], ['nao-existe', a.token], ['../x', a.token]]) corpos.add(await renderizar(slug, token));
    expect(corpos.size).toBe(1);
    const [corpo] = corpos;
    expect(corpo).toContain('Link inválido ou expirado.');
    expect(corpo).not.toContain(c.s.nome);
    expect(corpo).not.toContain(a.token);

    vi.stubEnv('PROTECAO_LIMITE_IP_DISPONIBILIDADE', '1');
    estadoNext.xff = '198.51.100.250';
    expect(await renderizar(a.slug, a.token)).toContain(c.s.nome);
    const limitado = await renderizar(a.slug, a.token);
    expect(limitado).toContain('Espere um pouco');
    expect(limitado).not.toContain(c.s.nome);
  });

  it('cabeçalhos da rota no next.config', async () => {
    const regra = (await nextConfig.headers!()).find((r) => r.source === '/:slug/remarcar/:token')!;
    expect(Object.fromEntries(regra.headers.map((h) => [h.key, h.value]))).toEqual({
      'Referrer-Policy': 'strict-origin',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
    });
  });
});

it('o aviso lê a linha pelo contexto do próprio salão: com o salão trocado, não acha destino', async () => {
  const c = await criarCenario();
  const outro = await criarCenario();
  const { id } = await criarComItens(c, [{ hora: '10:00' }]);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const q = { data: chave(D3), h0: valor(c.ana, '15:00', D3) };
  await remarcarAcao(null, formulario({ ...(await acessoDe(c, id)), ...camposDe(await abrir(c, id, q)) }));
  const [linha] = await linhasDe(id);
  const log = vi.fn();
  await enviarAvisoDeRemarcacao({ salaoId: outro.s.salaoId, remarcacaoId: linha.id }, { email: () => criarEmailSimulado(), log });
  expect(log).toHaveBeenCalledWith('aviso_remarcacao.sem_destino', expect.anything());
});
