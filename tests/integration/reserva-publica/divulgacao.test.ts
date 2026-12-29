import type pg from 'pg';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import PaginaPublicaDoSalao, { generateMetadata } from '@/app/(publico)/[slug]/page';
import { lerAvaliacoesPublicas } from '@/server/avaliacoes/leitura';
import { anonimizarCliente } from '@/server/clientes/anonimizar';
import { chaveDeData } from '@/server/reserva-publica/passos';
import type { ParametrosBrutos } from '@/server/reserva-publica/passos';
import { obterPrisma } from '@/server/repos/db';

import { definirAssinatura } from '../../support/reserva-publica';
import { AGORA, DIA, criarCenarioReserva, definirFuncionamento } from '../../support/reservas';
import type { CenarioReserva } from '../../support/reservas';
import { conectar } from '../../support/sql';
import { criarAvaliavel, ctxPublico, emitirLink, enviar } from '../avaliacoes/apoio';
import { ctxDoGestor } from '../clientes/apoio';
import { definirSlugAtual } from '../salao/apoio';

// D-052: metadados e JSON-LD da página real contra o PostgreSQL (CA-2, CA-3, CA-12, CA-14, CA-15, CA-17).

vi.mock('next/headers', () => ({ headers: async () => new Headers() }));

let c: pg.Client;
beforeAll(async () => {
  c = await conectar();
});
afterAll(async () => {
  await c.end();
});
beforeEach(() => {
  vi.stubEnv('APP_URL', 'https://exemplo.test');
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const db = () => obterPrisma();
const props = (slug: string, q: ParametrosBrutos = {}) => ({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(q) });
const meta = (slug: string) => generateMetadata(props(slug));
const html = async (slug: string, q?: ParametrosBrutos) => renderToStaticMarkup(await PaginaPublicaDoSalao(props(slug, q)));
/** O bloco JSON-LD do HTML, lido como um robô leria. */
function jsonLd(h: string): Record<string, unknown> {
  const blocos = [...h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)];
  expect(blocos).toHaveLength(1);
  return JSON.parse(blocos[0][1]);
}
const semServico = (k: CenarioReserva) => db().servico.updateMany({ where: { salaoId: k.s.salaoId }, data: { ativo: false } });

describe('CA-2 e CA-3: canonical e slug', () => {
  it('canonical, og:url e JSON-LD são APP_URL/{slug} em qualquer passo da reserva', async () => {
    const k = await criarCenarioReserva();
    const url = `https://exemplo.test/${k.s.slugAtual}`;
    const m = await meta(k.s.slugAtual);
    expect(m.alternates).toEqual({ canonical: url });
    expect(m.openGraph).toMatchObject({ url, images: [{ url: `${url}/previa.jpg` }] });
    const h = await html(k.s.slugAtual, { s: k.A, data: chaveDeData(DIA) });
    expect(jsonLd(h)).toEqual({ '@context': 'https://schema.org', '@type': 'BeautySalon', '@id': url, name: k.s.nome, url });
  });

  it('slug de 60 caracteres abre; de 61, 404', async () => {
    const k = await criarCenarioReserva();
    const slug = `s${k.s.salaoId.replaceAll('-', '')}`.padEnd(60, 'x');
    await definirSlugAtual(c, k.s.salaoId, slug);
    expect(await html(slug)).toContain(`<h1>${k.s.nome}</h1>`);
    await expect(html(`${slug}x`)).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
  });
});

describe('CA-12 e CA-15: JSON-LD na página', () => {
  it('os dados do perfil exibido; a descrição maliciosa não cria script e volta intacta', async () => {
    const k = await criarCenarioReserva();
    const descricao = '</script><script>alert(1)</script> "aspas" & mais';
    await db().salao.update({
      where: { id: k.s.salaoId },
      data: { descricao, telefoneE164: '+551134567890', instagram: 'studiobela', meiosPagamento: ['pix'] },
    });
    await definirFuncionamento(k.s.salaoId, { 1: [['09:00', '18:00']] });
    const h = await html(k.s.slugAtual);
    expect(h).not.toContain('<script>');
    const o = jsonLd(h);
    expect(o).toMatchObject({ description: descricao, telephone: '+551134567890' });
    expect(h).toContain(`href="${(o.sameAs as string[])[0]}"`);
    expect(o.openingHoursSpecification).toHaveLength(7);
  });
});

describe('CA-14: nota', () => {
  const avaliar = async (k: CenarioReserva, nota: string) => {
    // `criarAvaliavel` usa o gestor como profissional; aqui ele não tem perfil, então vale a Ana.
    const s = { ...k.s, gestor: { ...k.s.gestor, profissionalId: k.ana } };
    const a = await criarAvaliavel(c, s, { nome: 'Zuleica Única' });
    const { token } = await emitirLink(k.s, a.reservaId);
    expect(await enviar(k.s, token, { nota, comentario: 'Bom' })).toEqual({ resultado: 'enviada' });
    return a;
  };

  it('sem avaliação não há nota; com avaliações, média e total da página, sem nome de cliente', async () => {
    const k = await criarCenarioReserva();
    expect(jsonLd(await html(k.s.slugAtual))).not.toHaveProperty('aggregateRating');
    await avaliar(k, '5');
    await avaliar(k, '4');
    const { total, media } = await lerAvaliacoesPublicas(ctxPublico(k.s));
    const o = jsonLd(await html(k.s.slugAtual));
    expect(o.aggregateRating).toMatchObject({ ratingValue: media, reviewCount: total });
    expect([media, total]).toEqual([4.5, 2]);
    expect(JSON.stringify(o)).not.toContain('Zuleica');
  });

  it('retirar a única avaliação ou anonimizar a cliente remove a propriedade', async () => {
    const k = await criarCenarioReserva();
    const a = await avaliar(k, '5');
    await c.query('UPDATE avaliacao SET retirada_em = now(), retirada_por = $2 WHERE reserva_id = $1', [a.reservaId, k.s.gestor.usuarioId]);
    expect(jsonLd(await html(k.s.slugAtual))).not.toHaveProperty('aggregateRating');
    await c.query('UPDATE avaliacao SET retirada_em = NULL, retirada_por = NULL WHERE reserva_id = $1', [a.reservaId]);
    expect(jsonLd(await html(k.s.slugAtual))).toHaveProperty('aggregateRating');
    await anonimizarCliente(ctxDoGestor(k.s), { clienteId: a.clienteId }, new Date());
    expect(jsonLd(await html(k.s.slugAtual))).not.toHaveProperty('aggregateRating');
  });
});

describe('CA-17: noindex segue a decisão de agendamento', () => {
  it.each<[string, (k: CenarioReserva) => Promise<unknown>]>([
    ['suspenso manual', (k) => db().salao.update({ where: { id: k.s.salaoId }, data: { suspensoManualEm: AGORA } })],
    ['pendente', (k) => definirAssinatura(k.s.salaoId, 'pendente')],
    ['suspensa', (k) => definirAssinatura(k.s.salaoId, 'suspensa')],
    ['encerrada', (k) => definirAssinatura(k.s.salaoId, 'encerrada')],
    ['cancelada vencida', (k) => definirAssinatura(k.s.salaoId, 'cancelada', new Date('2020-01-01T00:00:00Z'))],
    ['sem serviço ofertável', semServico],
  ])('%s: a página abre com noindex e título sem "Agende online"', async (_n, preparar) => {
    const k = await criarCenarioReserva();
    await preparar(k);
    const m = await meta(k.s.slugAtual);
    expect(m.robots).toEqual({ index: false, follow: true });
    expect(m.title).toBe(k.s.nome);
    expect(await html(k.s.slugAtual)).toContain('Agendamento indisponível');
  });

  it('e-mail do gestor não confirmado não gera noindex; reativado, o salão perde o noindex', async () => {
    const k = await criarCenarioReserva();
    await c.query('UPDATE usuario SET email_confirmado_em = NULL WHERE id = $1', [k.s.gestor.usuarioId]);
    expect(await meta(k.s.slugAtual)).not.toHaveProperty('robots');
    await semServico(k);
    expect(await meta(k.s.slugAtual)).toHaveProperty('robots');
    await db().servico.updateMany({ where: { salaoId: k.s.salaoId }, data: { ativo: true } });
    expect(await meta(k.s.slugAtual)).not.toHaveProperty('robots');
  });
});
