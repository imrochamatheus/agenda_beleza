import type pg from 'pg';
import { renderToReadableStream } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import PaginaPainel from '@/app/painel/page';
import { hrefAgenda } from '@/app/painel/agenda/_componentes/links';
import { consultarAgenda } from '@/server/agenda/consultar';
import { TEXTO_CLIENTE_REMOVIDA } from '@/server/clientes/tipos';
import { trocarSlug } from '@/server/salao/configuracoes';
import { obterPrisma } from '@/server/repos/db';
import { criarTenantContext } from '@/server/tenant/context';

import { criarSessao, criarSuperAdmin } from '../../support/auth';
import { criarDoisSaloes, criarSalaoCompleto } from '../../support/factories';
import type { SalaoCompleto } from '../../support/factories';
import { aplicarSituacao, impressaoDoSalao } from '../../support/politica';
import { definirJornada, instalarContadorDeComandos } from '../../support/reservas';
import { conectar } from '../../support/sql';
import { anonimizarPorSql, criarCenario, inserirCliente, reservarComItens } from '../agenda/apoio';

import { criarProfissional, criarSalaoNovo, criarServico, semearAtendimentos } from './apoio';

// D-054 T-4: /painel renderizada com sessões reais e o PostgreSQL real (CA-1, CA-7, CA-12 a CA-18, CA-20, CA-21,
// CA-23). O relógio da página é o do processo: Date fixado em AGORA (só Date), numa hora em que o dia não vira.

const AGORA = new Date();
AGORA.setUTCHours(15, 0, 0, 0); // 12:00 em São Paulo
const em = (minutos: number) => new Date(AGORA.getTime() + minutos * 60_000);

const estado = vi.hoisted(() => ({ cookie: undefined as string | undefined, falhar: false }));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (nome: string) => (nome === 'ab_sessao' && estado.cookie !== undefined ? { name: nome, value: estado.cookie } : undefined),
  }),
  headers: async () => new Headers({ host: 'outro-host.exemplo' }),
}));
vi.mock('next/navigation', () => ({
  redirect: (d: string) => {
    throw new Error(`NEXT_REDIRECT ${d}`);
  },
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  usePathname: () => null,
}));
vi.mock('@/server/repos', async (original) => {
  const real = await original<typeof import('@/server/repos')>();
  return {
    ...real,
    repos: () => {
      const r = real.repos();
      if (!estado.falhar) return r;
      const lancar = async () => {
        throw new Error('falha simulada');
      };
      return { ...r, inicio: { ...r.inicio, fatosDoSalao: lancar }, assinaturas: { ...r.assinaturas, lerEstadoBruto: lancar } };
    },
  };
});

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
  estado.cookie = undefined;
  estado.falhar = false;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const contextoDoGestor = (s: SalaoCompleto) =>
  criarTenantContext({ usuarioId: s.gestor.usuarioId, papel: 'gestor', salaoId: s.salaoId, profissionalId: s.gestor.profissionalId });

async function entrar(usuarioId: string) {
  estado.cookie = (await criarSessao(usuarioId)).token;
}
/** HTML do `main` da página (o cabeçalho e o menu ficam fora das asserções). */
async function painel(): Promise<string> {
  const stream = await renderToReadableStream((await PaginaPainel()) as never);
  await stream.allReady;
  const html = await new Response(stream).text();
  return html.slice(html.indexOf('<main'));
}
const texto = (h: string) => h.replace(/<!--.*?-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

describe('gestor', () => {
  it('CA-1: salão novo, com os links corretos e o texto da página', async () => {
    const s = await criarSalaoNovo();
    await entrar(s.usuarioId);
    const h = await painel();
    const t = texto(h);
    expect(h).toContain('<h1>Olá, Helena</h1>');
    expect(t).toContain('0 de 4 passos prontos');
    expect(h).toMatch(/<li[^>]*aria-current="step"[^>]*>.*?<h3[^>]*>Informar o meio de pagamento<\/h3>/);
    for (const href of ['/painel/assinatura', '/painel/profissionais', '/painel/servicos']) expect(h).toContain(`href="${href}"`);
    expect(t).toContain('A página está no ar, mas mostra “Agendamento indisponível”.');
    expect(t).not.toContain('Nova reserva');
    expect(t).toContain('Nenhum atendimento hoje.');
    expect(h).toContain(`href="https://agenda.exemplo.com.br/${s.slug}"`);
    // CA-13: sem perfil, sem "Minha jornada". CA-19: sem JavaScript não há botão de copiar.
    expect(t).not.toContain('Minha jornada');
    expect(t).not.toContain('Copiar link');
  });

  it('CA-13: gestor que atende vê a agenda de todos, o endereço e a própria jornada', async () => {
    const s = await criarSalaoCompleto({ reserva: { inicio: em(60) } });
    await aplicarSituacao(s.salaoId, 'em_teste');
    await entrar(s.gestor.usuarioId);
    const h = await painel();
    expect(texto(h)).toContain(`com ${s.profissional.nome}`);
    expect(h).toContain(`<a href="/painel/profissionais/${s.gestor.profissionalId}/jornada">Minha jornada</a>`);
    expect(h).toContain(`href="/painel/agenda/reservas/${s.reserva.id}#item-${s.reserva.itemIds[0]}"`);
    expect(texto(h)).toContain('Quando puder');
    expect(texto(h)).toContain('2 atendimentos');
    // CA-17: nenhum telefone.
    expect(h).not.toContain(s.clientes.telefoneAtiva.slice(3));
    // "Ver agenda" abre hoje na visão dia.
    const { hoje } = await consultarAgenda(contextoDoGestor(s), {}, AGORA);
    expect(h).toContain(hrefAgenda('/painel/agenda', { data: hoje, visao: 'dia' }).replace('&', '&amp;'));
  });

  it.each(['suspensa', 'encerrada', 'manual', 'pendente', 'sem_assinatura'] as const)('CA-7: %s não oferece "Nova reserva" nem diz aberta', async (situacao) => {
    const s = await criarSalaoCompleto({ reserva: { inicio: em(60) } });
    await aplicarSituacao(s.salaoId, situacao);
    await entrar(s.gestor.usuarioId);
    const t = texto(await painel());
    expect(t).toContain(s.clientes.nomeAtiva);
    expect(t).not.toContain('Nova reserva');
    expect(t).not.toContain('aberta para reservas');
    expect(t).toContain('“Agendamento indisponível”');
    expect(t.includes('Informar o meio de pagamento')).toBe(situacao === 'pendente' || situacao === 'sem_assinatura');
    expect(t).not.toContain('Quando puder');
  });

  it('CA-18: slug atual com a origem de APP_URL, nunca o Host nem o histórico; inválida → relativo', async () => {
    const s = await criarSalaoCompleto();
    await aplicarSituacao(s.salaoId, 'em_teste'); // sem faixa: o único `role="status"` possível é o de "Copiar link"
    const novo = `${s.slugAtual}-novo`;
    const r = await trocarSlug(contextoDoGestor(s), { slug: novo });
    expect(r.resultado).toBe('trocado');
    await entrar(s.gestor.usuarioId);
    const h = await painel();
    expect(h).toContain(`href="https://agenda.exemplo.com.br/${novo}"`);
    expect(h).not.toContain(`${s.slugAtual}"`);
    expect(h).not.toContain(s.slugHistorico);
    expect(h).not.toContain('outro-host');
    for (const invalida of ['nada disso', undefined]) {
      vi.stubEnv('APP_URL', invalida);
      const relativo = await painel();
      expect(relativo).toContain(`href="/${novo}"`);
      expect(relativo).not.toContain('role="status"');
    }
  });

  it('CA-21: falha no estado e nos passos → a página abre com a agenda e não afirma nada', async () => {
    const s = await criarSalaoCompleto({ reserva: { inicio: em(60) } });
    await entrar(s.gestor.usuarioId);
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    estado.falhar = true;
    const t = texto(await painel());
    expect(t).toContain(s.clientes.nomeAtiva);
    expect(t).toContain('Não foi possível verificar agora se a página está recebendo reservas.');
    expect(t).not.toMatch(/passos|Quando puder|aberta para reservas|Nova reserva/);
    const logs = aviso.mock.calls.map((x) => JSON.parse(String(x[0])) as Record<string, string>);
    expect(logs.map((l) => l.leitura).sort()).toEqual(['estado', 'passos']);
    expect(logs.every((l) => l.evento === 'painel.leitura_falhou' && l.salaoId === s.salaoId)).toBe(true);
    expect(JSON.stringify(logs)).not.toMatch(/falha simulada|Cliente|salao-/);
  });
});

describe('profissional', () => {
  it('CA-12: só o próprio item da reserva de duas pessoas; nada do gestor no HTML', async () => {
    const ce = await criarCenario();
    const cli = await inserirCliente(c, ce.s.salaoId, 'Joaquina Rara', '+5511955550042');
    await obterPrisma().profissional.update({ where: { id: ce.bia }, data: { nome: 'Betânia' } });
    await reservarComItens(c, ce, {
      profissionalId: ce.ana,
      inicio: em(60),
      clienteId: cli,
      itens: [
        { servicoId: ce.B, precoCentavos: 7000, duracaoMin: 30, profissionalId: ce.ana, inicio: em(60) },
        { servicoId: ce.A, precoCentavos: 5000, duracaoMin: 30, profissionalId: ce.bia, inicio: em(90) },
      ],
    });
    await entrar(ce.s.profissional.usuarioId);
    const h = await painel();
    const t = texto(h);
    expect(t).toContain('Joaquina Rara');
    expect(t).toContain('1 atendimento');
    expect(h).not.toMatch(/Bet|com Ana|passos|Página do salão|\/painel\/assinatura|Quando puder|955550042/);
    expect(h).not.toContain(ce.s.slugAtual);
    expect(h).toContain(`<a href="/painel/profissionais/${ce.ana}/jornada">Minha jornada</a>`);
  });

  it('CA-14: sem jornada vê a orientação; com jornada só noutro dia (folga hoje), não', async () => {
    const ce = await criarCenario();
    const FALTA = 'Sua jornada ainda não foi cadastrada. Fale com o gestor do salão.';
    await definirJornada(ce.s.salaoId, ce.ana, []);
    await entrar(ce.s.profissional.usuarioId);
    expect(texto(await painel())).toContain(FALTA);
    await obterPrisma().jornada.create({
      data: { salaoId: ce.s.salaoId, profissionalId: ce.ana, diaSemana: (AGORA.getUTCDay() + 1) % 7, inicioMin: 540, fimMin: 600 },
    });
    const folga = texto(await painel());
    expect(folga).not.toContain(FALTA);
    expect(folga).toContain('Nenhum atendimento hoje.');
  });
});

describe('isolamento e acesso', () => {
  it('CA-15: o HTML do salão A nada traz do B', async () => {
    const { a, b } = await criarDoisSaloes();
    // As fábricas marcam a reserva para daqui a 7 dias: a de B vai para hoje.
    const hojeDeB = await criarSalaoCompleto({ reserva: { inicio: em(60) }, cliente: { nome: 'Cliente do Outro' } });
    await entrar(a.gestor.usuarioId);
    const h = await painel();
    for (const s of [b, hojeDeB]) {
      for (const dado of [s.nome, s.slugAtual, s.clientes.nomeAtiva, s.profissional.nome, s.reserva.id]) expect(h).not.toContain(dado);
    }
    expect(texto(h)).toContain('Nenhum atendimento hoje.');
    // Nenhum parâmetro de URL é lido: a página não recebe argumentos.
    expect(PaginaPainel).toHaveLength(0);
  });

  it('CA-16: sem sessão redireciona; super admin recebe "Acesso negado" sem dados', async () => {
    await expect(PaginaPainel()).rejects.toThrow('NEXT_REDIRECT /entrar?proximo=%2Fpainel');
    const admin = await criarSuperAdmin({ totpVerificado: true });
    estado.cookie = (admin.credencial as { token: string }).token;
    const h = await painel();
    expect(texto(h)).toContain('Acesso negado');
    expect(h).not.toContain('Hoje');
  });

  it('CA-17: cliente anonimizada', async () => {
    const s = await criarSalaoCompleto({ reserva: { inicio: em(60) }, cliente: { nome: 'Nome Apagado' } });
    await anonimizarPorSql(c, s.clientes.ativaId);
    await entrar(s.gestor.usuarioId);
    const t = texto(await painel());
    expect(t).toContain(TEXTO_CLIENTE_REMOVIDA);
    expect(t).not.toContain('Nome Apagado');
  });
});

it('CA-23: abrir a página não grava nada', async () => {
  const s = await criarSalaoCompleto({ reserva: { inicio: em(-120) } });
  const ler = async () => ({
    salao: await impressaoDoSalao(c, s.salaoId),
    mensagens: await obterPrisma().mensagem.count({ where: { salaoId: s.salaoId } }),
    assinaturas: await obterPrisma().assinatura.count({ where: { salaoId: s.salaoId } }),
  });
  const antes = await ler();
  for (const usuarioId of [s.gestor.usuarioId, s.profissional.usuarioId]) {
    await entrar(usuarioId);
    await painel();
  }
  expect(await ler()).toEqual(antes);
});

it('CA-20: a página inteira faz o mesmo número de instruções SQL em qualquer volume', async () => {
  // Fora de uma renderização RSC o `cache` do React não memoriza: aqui a faixa e a tela leem o estado duas vezes.
  // O compartilhamento é provado no unitário de estado-da-requisicao e no build real (D-054 T-6), não aqui.
  const contagens: number[] = [];
  for (const [profissionais, servicos, atendimentos] of [[0, 0, 0], [1, 1, 1], [20, 50, 100]] as const) {
    const s = await criarSalaoNovo();
    const ids: string[] = [];
    for (let i = 0; i < profissionais; i += 1) ids.push(await criarProfissional(s.salaoId, `P${i}`));
    for (const id of ids) await definirJornada(s.salaoId, id, [['09:00', '18:00']]);
    let servicoId = '';
    for (let i = 0; i < servicos; i += 1) servicoId = await criarServico(s.salaoId, `S${i}`, ids);
    if (atendimentos > 0) await semearAtendimentos(c, { salaoId: s.salaoId, profissionalId: ids[0], servicoId, inicio: em(10), n: atendimentos });
    await entrar(s.usuarioId);
    const contador = instalarContadorDeComandos();
    try {
      await painel();
      contagens.push(contador.contar());
    } finally {
      await contador.encerrar();
    }
  }
  expect(new Set(contagens).size).toBe(1);
});
