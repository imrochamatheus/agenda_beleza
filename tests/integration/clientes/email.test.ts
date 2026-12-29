import type pg from 'pg';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ListaClientes } from '@/app/painel/clientes/ListaClientes';
import { anonimizarCliente } from '@/server/clientes/anonimizar';
import * as acoes from '@/server/clientes/clientes.acao';
import { listar, obter, upsertCliente } from '@/server/clientes/servico';
import { MENSAGENS_CLIENTE } from '@/server/clientes/tipos';
import type { EntradaEditarCliente } from '@/server/clientes/tipos';
import { repos } from '@/server/repos';

import { criarDoisSaloes, criarSalaoCompleto } from '../../support/factories';
import type { SalaoCompleto } from '../../support/factories';
import { conectar, telefoneNovo } from '../../support/sql';

import { NAO_ENCONTRADO, credGestor, ctxDoGestor, fotografiaReservas, inserirCliente, linhaCliente } from './apoio';

// D-057: e-mail no cadastro da cliente contra PostgreSQL real (CA-8, 9, 10, 15, 16, 17, 20 e 22).

let c: pg.Client;
let a: SalaoCompleto;
let b: SalaoCompleto;

beforeAll(async () => {
  c = await conectar();
  ({ a, b } = await criarDoisSaloes());
});
beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterAll(async () => {
  vi.restoreAllMocks();
  await c.end();
});

const editar = async (s: SalaoCompleto, entrada: Record<string, unknown>) => acoes.editarCliente.executar(await credGestor(s), entrada as EntradaEditarCliente);
const emailDe = async (id: string) => (await linhaCliente(c, id)).email;
const upsert = async (s: SalaoCompleto, telefone: string, email?: unknown, nome = 'Fulana') => {
  const r = await upsertCliente(ctxDoGestor(s), { telefone, nome, email });
  if (r.resultado !== 'ok') throw new Error('esperava ok');
  return r;
};

describe('upsert', () => {
  it('CA-8: preenche, mantém sem e-mail informado, troca; mesmo id e resultado sem o e-mail', async () => {
    const tel = telefoneNovo();
    const { cliente } = await upsert(a, tel);
    expect(await emailDe(cliente.id)).toBeNull();
    const r = await upsert(a, tel, ' B@X.com ');
    expect(r).toEqual({ resultado: 'ok', criada: false, cliente: { id: cliente.id, nome: 'Fulana', telefoneE164: tel } });
    expect(await emailDe(cliente.id)).toBe('b@x.com');
    for (const vazio of [undefined, null, '', '  ']) await upsert(a, tel, vazio);
    expect(await emailDe(cliente.id)).toBe('b@x.com');
    await upsert(a, tel, 'c@x.com');
    expect(await emailDe(cliente.id)).toBe('c@x.com');
  });

  it('inválido: erro no campo e nada gravado', async () => {
    const tel = telefoneNovo();
    const { cliente } = await upsert(a, tel, 'a@x.com');
    const antes = await linhaCliente(c, cliente.id);
    expect(await upsertCliente(ctxDoGestor(a), { telefone: tel, nome: 'Outra', email: 'x' })).toEqual({
      resultado: 'invalido',
      erros: { email: MENSAGENS_CLIENTE.email },
    });
    expect(await linhaCliente(c, cliente.id)).toEqual(antes);
  });

  it('CA-9: o mesmo e-mail em telefones diferentes são duas clientes', async () => {
    const x = await upsert(a, telefoneNovo(), 'familia@x.com');
    const y = await upsert(a, telefoneNovo(), 'familia@x.com');
    expect([x.criada, y.criada]).toEqual([true, true]);
    expect(x.cliente.id).not.toBe(y.cliente.id);
  });

  it('CA-10: gravar, editar e excluir em A não toca o mesmo telefone em B; o gestor de A não lê nem edita a de B', async () => {
    const tel = telefoneNovo();
    const emB = await upsert(b, tel, 'em-b@x.com');
    const antes = await linhaCliente(c, emB.cliente.id);
    const emA = await upsert(a, tel, 'em-a@x.com');
    await editar(a, { id: emA.cliente.id, nome: 'A', telefone: tel, email: 'x' });
    await editar(a, { id: emA.cliente.id, nome: 'Fulana', telefone: tel, email: 'outro@x.com' });
    await anonimizarCliente(ctxDoGestor(a), { clienteId: emA.cliente.id }, new Date());
    expect(await editar(a, { id: emB.cliente.id, nome: 'Roubo', telefone: tel, email: 'r@x.com' })).toEqual(NAO_ENCONTRADO);
    await expect(obter(ctxDoGestor(a), emB.cliente.id)).rejects.toThrow();
    expect(await linhaCliente(c, emB.cliente.id)).toEqual(antes);
  });
});

describe('CA-15 e CA-16: edição pelo gestor', () => {
  it('trocar só o e-mail grava e aparece; reservas intactas; igual não escreve; ausente mantém; vazio apaga', async () => {
    const s = await criarSalaoCompleto();
    const id = s.clientes.ativaId;
    const dados = { id, nome: s.clientes.nomeAtiva, telefone: s.clientes.telefoneAtiva };
    const reservas = await fotografiaReservas(c, s.salaoId);
    expect(await editar(s, { ...dados, email: ' Nova@X.com ' })).toMatchObject({ ok: true, dados: { alterada: true, cliente: { email: 'nova@x.com' } } });
    expect((await obter(ctxDoGestor(s), id)).cliente.email).toBe('nova@x.com');
    expect(await fotografiaReservas(c, s.salaoId)).toEqual(reservas);

    const antes = await linhaCliente(c, id);
    for (const email of ['nova@x.com', 'NOVA@x.com', undefined]) {
      expect(await editar(s, { ...dados, email })).toMatchObject({ ok: true, dados: { alterada: false, cliente: { email: 'nova@x.com' } } });
    }
    expect(await editar(s, { ...dados, email: 'x@' })).toEqual({ ok: true, dados: { resultado: 'invalido', erros: { email: MENSAGENS_CLIENTE.email } } });
    expect(await linhaCliente(c, id)).toEqual(antes);

    // Campo ausente (formulário antigo) mudando outro campo: o e-mail fica.
    await editar(s, { ...dados, nome: 'Outro Nome' });
    expect(await linhaCliente(c, id)).toMatchObject({ nome: 'Outro Nome', email: 'nova@x.com' });
    expect(await editar(s, { ...dados, email: '' })).toMatchObject({ ok: true, dados: { alterada: true, cliente: { email: null } } });
    expect(await emailDe(id)).toBeNull();
  });

  it('CA-16: telefone de outra cliente: recusado, e nem o e-mail é gravado', async () => {
    const s = await criarSalaoCompleto();
    const tel = telefoneNovo();
    await inserirCliente(c, s.salaoId, 'Yara', tel);
    const antes = await linhaCliente(c, s.clientes.ativaId);
    expect(await editar(s, { id: s.clientes.ativaId, nome: 'X Y', telefone: tel, email: 'n@x.com' })).toMatchObject({
      dados: { resultado: 'recusado', motivo: 'telefone_em_uso' },
    });
    expect(await linhaCliente(c, s.clientes.ativaId)).toEqual(antes);
  });
});

describe('CA-17: lista e busca', () => {
  it('não encontra pelo e-mail e nenhuma leitura de lista o devolve', async () => {
    const s = await criarSalaoCompleto();
    await c.query("UPDATE cliente SET email = 'segredo@zzz.com' WHERE id = $1", [s.clientes.ativaId]);
    for (const q of ['segredo@zzz.com', 'segredo', 'zzz']) expect((await listar(ctxDoGestor(s), { q })).total).toBe(0);
    const lista = await listar(ctxDoGestor(s), {});
    expect(lista.itens.map((i) => i.id)).toContain(s.clientes.ativaId);
    expect(renderToStaticMarkup(ListaClientes({ lista, base: '/painel/clientes', hrefDetalhe: (id: string) => id }))).toContain(s.clientes.nomeAtiva);
    const r = repos().clientes;
    const ctx = ctxDoGestor(s);
    const lidos = [lista, await r.listar(ctx), await r.renomear(ctx, s.clientes.ativaId, 'Renomeada'), await r.buscarPorTelefone(ctx, s.clientes.telefoneAtiva)];
    expect(JSON.stringify(lidos)).not.toMatch(/segredo|email/);
  });
});

describe('CA-20 e CA-22: exclusão', () => {
  it('nome, telefone e e-mail somem juntos; o detalhe não mostra; o mesmo telefone vira outra cliente', async () => {
    const tel = telefoneNovo();
    const { cliente } = await upsert(a, tel, 'vai@embora.com');
    expect(await anonimizarCliente(ctxDoGestor(a), { clienteId: cliente.id }, new Date())).toMatchObject({ resultado: 'anonimizada' });
    expect(await linhaCliente(c, cliente.id)).toMatchObject({ nome: null, telefone_e164: null, email: null });
    expect((await obter(ctxDoGestor(a), cliente.id)).cliente).toMatchObject({ anonimizada: true, email: null });
    const nova = await upsert(a, tel, 'volta@x.com');
    expect(nova).toMatchObject({ criada: true });
    expect(nova.cliente.id).not.toBe(cliente.id);
    expect([await emailDe(nova.cliente.id), await emailDe(cliente.id)]).toEqual(['volta@x.com', null]);
  });
});
