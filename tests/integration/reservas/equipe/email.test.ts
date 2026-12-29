import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { criarReservaManualAcao } from '@/app/painel/agenda/nova/acoes';
import { estadoInicial, valoresVazios } from '@/app/painel/agenda/nova/estado';
import PaginaNovaReserva from '@/app/painel/agenda/nova/page';
import { obterPrisma } from '@/server/repos/db';

import { criarSessao } from '../../../support/auth';
import { contarLinhas, criarCenarioReserva } from '../../../support/reservas';

// D-057 CA-13 e CA-14: e-mail opcional na nova reserva da equipe, pela casca real com sessão no PostgreSQL.
// Só next/headers (cookies) e next/navigation são substituídos.

const estadoNext = vi.hoisted(() => ({ cookie: undefined as string | undefined }));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (nome: string) => (nome === 'ab_sessao' && estadoNext.cookie !== undefined ? { name: nome, value: estadoNext.cookie } : undefined),
  }),
}));
vi.mock('next/navigation', () => ({
  redirect: (destino: string) => {
    throw new Error(`NEXT_REDIRECT ${destino}`);
  },
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  usePathname: () => null,
}));

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe.each(['gestor', 'profissional'] as const)('como %s', (papel) => {
  it('vazio mantém, válido troca, inválido é erro do campo sem gravar; o e-mail guardado nunca aparece', async () => {
    const c = await criarCenarioReserva();
    estadoNext.cookie = (await criarSessao(papel === 'gestor' ? c.s.gestor.usuarioId : c.s.profissional.usuarioId)).token;
    const { ativaId: id, telefoneAtiva: telefone } = c.s.clientes;
    const db = obterPrisma();
    await db.cliente.update({ where: { id }, data: { email: 'guardado@x.com' } });
    const emailAtual = async () => (await db.cliente.findUniqueOrThrow({ where: { id }, select: { email: true } })).email;
    const respostas: unknown[] = [renderToStaticMarkup(await PaginaNovaReserva({ searchParams: Promise.resolve({}) }))];

    const enviar = async (hora: string, email: string) => {
      const fd = new FormData();
      const campos = {
        data: '2035-03-06',
        itens: '1',
        'item-1-servico': c.A,
        'item-1-profissional': c.ana,
        'item-1-hora': hora,
        nome: 'Cliente de Balcão',
        telefone,
        email,
        chave: crypto.randomUUID(),
      };
      for (const [k, v] of Object.entries(campos)) fd.set(k, v);
      const r = await criarReservaManualAcao(estadoInicial('x', valoresVazios()), fd);
      respostas.push(r);
      return r;
    };

    expect((await enviar('10:00', '')).criada).not.toBeNull();
    expect(await emailAtual()).toBe('guardado@x.com');

    const antes = await contarLinhas(c.s.salaoId);
    const erro = await enviar('11:00', 'nova@');
    expect(erro).toMatchObject({
      criada: null,
      mensagem: null,
      erros: { email: 'Informe um e-mail válido, por exemplo nome@exemplo.com.' },
      valores: { nome: 'Cliente de Balcão', telefone, email: 'nova@' },
    });
    expect(await contarLinhas(c.s.salaoId)).toEqual(antes);
    expect(await emailAtual()).toBe('guardado@x.com');

    const criada = await enviar('11:00', ' Nova@X.com ');
    expect(criada.criada).not.toBeNull();
    expect(criada.valores.email).toBe('');
    expect(await emailAtual()).toBe('nova@x.com');

    expect(JSON.stringify(respostas)).not.toContain('guardado');
  });
});
