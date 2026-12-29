import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import PaginaDeAuditoria from '@/app/admin/auditoria/page';
import PaginaDeMensagens from '@/app/admin/mensagens/page';
import PaginaDoSalao from '@/app/admin/saloes/[id]/page';
import PaginaAgenda from '@/app/painel/agenda/page';
import PaginaReserva from '@/app/painel/agenda/reservas/[id]/page';
import PaginaClientes from '@/app/painel/clientes/page';
import { consultarAgenda } from '@/server/agenda/consultar';
import { anonimizarCliente } from '@/server/clientes/anonimizar';
import { editar } from '@/server/clientes/servico';
import { obterPrisma } from '@/server/repos/db';
import { reservarPelaPagina } from '@/server/reserva-publica/servico';

import { adminDeTeste } from '../../support/admin-saloes';
import { criarSessao } from '../../support/auth';
import { AGORA, criarCenarioReserva, entradaPublica } from '../../support/reserva-publica';
import { conectar, telefoneNovo } from '../../support/sql';

// D-057 CA-18 e CA-23: onde o e-mail da cliente NÃO pode aparecer. PostgreSQL real; só next/headers e
// next/navigation são substituídos.

const jar = vi.hoisted(() => ({}) as Record<string, string | undefined>);
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (nome: string) => (jar[nome] === undefined ? undefined : { name: nome, value: jar[nome] }) }),
  headers: async () => new Headers(),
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

const MARCA = 'sigilosa';
let c: pg.Client;
beforeAll(async () => {
  c = await conectar();
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const k of Object.keys(jar)) delete jar[k];
});
afterAll(async () => {
  await c.end();
});

/** Tabelas do schema public, fora `cliente`, com alguma linha que contém o texto em qualquer coluna. */
async function tabelasCom(texto: string): Promise<string[]> {
  const { rows } = await c.query<{ t: string }>(
    "SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> 'cliente' ORDER BY 1",
  );
  expect(rows.map((r) => r.t)).toEqual(expect.arrayContaining(['mensagem', 'mensagem_tentativa', 'auditoria', 'email_log']));
  const achadas: string[] = [];
  for (const { t } of rows) {
    if ((await c.query(`SELECT 1 FROM "${t}" x WHERE to_jsonb(x)::text ILIKE $1 LIMIT 1`, [`%${texto}%`])).rowCount) achadas.push(t);
  }
  return achadas;
}
const totalDeEmails = async () => (await c.query<{ n: number }>('SELECT count(*)::int AS n FROM email_log')).rows[0].n;

describe('CA-23: criação, envio, edição e anonimização', () => {
  it('o e-mail não vai a log, tentativa, auditoria nem outra tabela além do aviso, criar não envia nada e a anonimização limpa tudo', async () => {
    const cen = await criarCenarioReserva();
    const saida: unknown[] = [];
    for (const nivel of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, nivel).mockImplementation((...a) => void saida.push(a.map(String)));
    const emails = await totalDeEmails();
    const telefone = telefoneNovo();
    const entrada = entradaPublica(cen, { telefone, email: `${MARCA}@x.com` });

    expect((await reservarPelaPagina({ ...entrada, email: `${MARCA}@` }, AGORA)).resultado).toBe('invalido');
    expect((await reservarPelaPagina(entrada, AGORA)).resultado).toBe('confirmada');
    expect((await reservarPelaPagina(entradaPublica(cen, { telefone, email: `${MARCA}2@x.com` }), AGORA)).resultado).toBe('reescolher');
    // D-056: criar a reserva não registra nem enfileira mensagem.
    expect(await obterPrisma().mensagem.count({ where: { salaoId: cen.s.salaoId } })).toBe(0);

    const { id } = await obterPrisma().cliente.findFirstOrThrow({ where: { salaoId: cen.s.salaoId, telefoneE164: telefone } });
    expect(await editar(cen.ctxEquipe, { id, nome: 'Maria', telefone, email: `${MARCA}3@x.com` })).toMatchObject({ resultado: 'ok', alterada: true });
    expect(await tabelasCom(MARCA)).toEqual([]);

    // D-056: um aviso por e-mail guarda o endereço só em `mensagem`, e a anonimização o apaga.
    const reserva = await obterPrisma().reserva.findFirstOrThrow({ where: { salaoId: cen.s.salaoId } });
    await obterPrisma().mensagem.create({
      data: { salaoId: cen.s.salaoId, reservaId: reserva.id, tipo: 'remarcacao', revisao: 1, canal: 'email', estado: 'enviada', destinatarioEmail: `${MARCA}3@x.com` },
    });
    expect(await tabelasCom(MARCA)).toEqual(['mensagem']);
    expect(await anonimizarCliente(cen.ctxEquipe, { clienteId: id }, AGORA)).toMatchObject({ resultado: 'anonimizada' });

    expect(await tabelasCom(MARCA)).toEqual([]);
    expect(saida.length).toBeGreaterThan(0);
    expect(JSON.stringify(saida)).not.toContain(MARCA);
    expect(await totalDeEmails()).toBe(emails);
  });
});

describe('CA-18: telas e dados sem o e-mail', () => {
  it('agenda, detalhe da reserva (gestor e profissional), lista de clientes e super admin', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const cen = await criarCenarioReserva();
    const telefone = telefoneNovo();
    const r = await reservarPelaPagina(entradaPublica(cen, { nome: 'Maria Visível', telefone, email: `${MARCA}@x.com` }), AGORA);
    expect(r.resultado).toBe('confirmada');
    const reserva = await obterPrisma().reserva.findFirstOrThrow({ where: { salaoId: cen.s.salaoId } });
    const html = async (p: Promise<unknown>) => renderToStaticMarkup((await p) as ReactElement);
    const q = <T,>(v: T) => Promise.resolve(v);

    for (const usuarioId of [cen.s.gestor.usuarioId, cen.s.profissional.usuarioId]) {
      jar.ab_sessao = (await criarSessao(usuarioId)).token;
      const telas = [
        await html(PaginaAgenda({ searchParams: q({ data: '2026-12-01' }) })),
        await html(PaginaReserva({ params: q({ id: reserva.id }), searchParams: q({}) })),
      ];
      for (const t of telas) {
        expect(t).toContain('Maria Visível');
        expect(t).not.toContain(MARCA);
      }
    }
    jar.ab_sessao = (await criarSessao(cen.s.gestor.usuarioId)).token;
    const lista = await html(PaginaClientes({ searchParams: q({}) }));
    expect(lista).toContain('Maria Visível');
    expect(lista).not.toContain(MARCA);

    const vista = await consultarAgenda(cen.ctxEquipe, { data: '2026-12-01' }, AGORA);
    expect(JSON.stringify(vista)).toContain('Maria Visível');
    expect(JSON.stringify(vista)).not.toContain(MARCA);

    jar.ab_admin = (await adminDeTeste()).cred.admin!.token;
    const telasDoAdmin = [
      await html(PaginaDoSalao({ params: q({ id: cen.s.salaoId }) })),
      await html(PaginaDeMensagens({ searchParams: q({ salao: cen.s.salaoId }) })),
      await html(PaginaDeAuditoria({ searchParams: q({}) })),
    ];
    for (const t of telasDoAdmin) {
      expect(t).not.toContain('Acesso negado');
      expect(t).not.toContain(MARCA);
    }
  });
});
