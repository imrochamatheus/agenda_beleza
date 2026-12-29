import type pg from 'pg';
import { renderToReadableStream } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import PaginaPublicaDoSalao from '@/app/(publico)/[slug]/page';
import PaginaPainel from '@/app/painel/page';
import { obterPrisma } from '@/server/repos/db';

import { criarSessao } from '../../support/auth';
import { aplicarSituacao } from '../../support/politica';
import type { SituacaoDeTeste } from '../../support/politica';
import { ipNovo } from '../../support/reserva-publica';
import { definirJornada } from '../../support/reservas';
import { conectar } from '../../support/sql';
import { criarCenario, inserirCliente, reservarComItens } from '../agenda/apoio';

// D-054, verificação independente do tester: a frase do link confrontada com a página pública REALMENTE renderizada nas
// situações da assinatura (CA-7, RN-24), e o documento INTEIRO do profissional, cabeçalho e menu incluídos (CA-12).

const AGORA = new Date();
AGORA.setUTCHours(15, 0, 0, 0);
const em = (minutos: number) => new Date(AGORA.getTime() + minutos * 60_000);

const estado = vi.hoisted(() => ({ cookie: '', ip: '' }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (nome: string) => (nome === 'ab_sessao' ? { name: nome, value: estado.cookie } : undefined) }),
  headers: async () => new Headers({ 'x-forwarded-for': estado.ip }),
}));

let c: pg.Client;
beforeAll(async () => {
  c = await conectar();
});
afterAll(async () => {
  await c.end();
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: AGORA });
  vi.stubEnv('APP_URL', 'https://agenda.exemplo.com.br');
  vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
  estado.ip = ipNovo();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function html(elemento: unknown): Promise<string> {
  const stream = await renderToReadableStream(elemento as never);
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<!--.*?-->/g, '');
}
async function painelDe(usuarioId: string) {
  estado.cookie = (await criarSessao(usuarioId)).token;
  return html(await PaginaPainel());
}
const publica = async (slug: string) =>
  html(await PaginaPublicaDoSalao({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) }));

const ABERTA = 'A página está aberta para reservas.';
const INDISPONIVEL = 'mas mostra “Agendamento indisponível”.';
const FALTA = 'mas ainda não oferece horários.';

describe('CA-7 e RN-24: a frase do link diz o que a página pública mostra', () => {
  it.each<[SituacaoDeTeste, boolean]>([
    ['sem_assinatura', false], ['em_teste', true], ['ativa', true], ['em_carencia', true], ['cancelada', true],
    ['pendente', false], ['suspensa', false], ['encerrada', false], ['manual', false], ['cancelada_vencida', false],
  ])('%s', async (situacao, aberta) => {
    const ce = await criarCenario();
    await aplicarSituacao(ce.s.salaoId, situacao);
    const painel = await painelDe(ce.s.gestor.usuarioId);
    const pagina = await publica(ce.s.slugAtual);
    expect(pagina.includes('Agendamento indisponível')).toBe(!aberta);
    expect(painel.includes(ABERTA)).toBe(aberta);
    expect(painel.includes(INDISPONIVEL)).toBe(!aberta);
    expect(painel).not.toContain(FALTA);
    expect(painel.includes('>Nova reserva<')).toBe(aberta);
    // D-059: sem assinatura a página pública não aceita reservas, como em `pendente`; falta só o passo do pagamento.
    const falta = situacao === 'sem_assinatura' || situacao === 'pendente';
    expect(painel.includes('3 de 4 passos prontos')).toBe(falta);
    expect(painel.includes('Informar o meio de pagamento')).toBe(falta);
    expect(painel.includes('dias grátis. A cobrança só vem depois do teste. As reservas abrem quando a assinatura é ativada.')).toBe(situacao === 'sem_assinatura');
  });

  it('assinatura ativa sem ninguém que execute, e depois sem jornada: nunca "aberta"', async () => {
    const ce = await criarCenario();
    await aplicarSituacao(ce.s.salaoId, 'ativa');
    const ids = (await obterPrisma().profissional.findMany({ where: { salaoId: ce.s.salaoId }, select: { id: true } })).map((p) => p.id);
    for (const id of ids) await definirJornada(ce.s.salaoId, id, []);
    expect(await painelDe(ce.s.gestor.usuarioId)).toContain(FALTA);
    await obterPrisma().servicoProfissional.deleteMany({ where: { salaoId: ce.s.salaoId } });
    const painel = await painelDe(ce.s.gestor.usuarioId);
    expect(painel).toContain(FALTA);
    expect(painel).not.toContain(ABERTA);
  });
});

it('CA-12 e CA-17: o documento inteiro do profissional não traz a colega, o endereço, os passos nem telefone', async () => {
  const ce = await criarCenario();
  await aplicarSituacao(ce.s.salaoId, 'em_teste');
  await obterPrisma().profissional.update({ where: { id: ce.bia }, data: { nome: 'Zuleica Colega' } });
  const cliente = await inserirCliente(c, ce.s.salaoId, 'Joaquina <Rara>', '+5511955550077');
  await reservarComItens(c, ce, {
    profissionalId: ce.ana,
    inicio: em(60),
    clienteId: cliente,
    itens: [
      { servicoId: ce.B, precoCentavos: 7000, duracaoMin: 30, profissionalId: ce.ana, inicio: em(60) },
      { servicoId: ce.A, precoCentavos: 5000, duracaoMin: 30, profissionalId: ce.bia, inicio: em(90) },
    ],
  });
  const h = await painelDe(ce.s.profissional.usuarioId);
  expect(h).toContain('Joaquina &lt;Rara&gt;');
  expect(h).toContain('>1 atendimento<');
  expect(h).not.toMatch(/Zuleica|5555-?0077|55550077|passos prontos|Página do salão|\/painel\/assinatura|agenda\.exemplo/);
  expect(h).not.toContain(ce.bia);
  expect(h).not.toContain(ce.s.slugAtual);
});
