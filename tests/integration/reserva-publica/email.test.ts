import { randomUUID } from 'node:crypto';

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { obterPrisma } from '@/server/repos/db';
import { reservarPelaPagina } from '@/server/reserva-publica/servico';
import type { EntradaReservaPublica } from '@/server/reserva-publica/tipos';

import { contarLinhas } from '../../support/reservas';
import { AGORA, DIA, criarCenarioReserva, enfileirar, entradaPublica, sp } from '../../support/reserva-publica';
import type { CenarioReserva } from '../../support/reserva-publica';
import { telefoneNovo } from '../../support/sql';

// D-057: e-mail na reserva pela página, contra o PostgreSQL real (CA-1, 2, 3, 6, 8 e 12).

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterAll(() => {
  vi.restoreAllMocks();
});

const reservar = (e: EntradaReservaPublica) => reservarPelaPagina(e, AGORA, { enfileirar });
const clienteDe = (c: CenarioReserva, telefoneE164: string) =>
  obterPrisma().cliente.findFirst({ where: { salaoId: c.s.salaoId, telefoneE164 }, select: { id: true, email: true, nome: true } });
const as = (h: string) => sp(DIA, h).toISOString();

describe('CA-1 e CA-2: obrigatório e normalizado', () => {
  it('grava aparado e em minúsculas', async () => {
    const c = await criarCenarioReserva();
    const telefone = telefoneNovo();
    const r = await reservar(entradaPublica(c, { telefone, email: ' Maria@Exemplo.COM ' }));
    expect(r.resultado).toBe('confirmada');
    expect(JSON.stringify(r).toLowerCase()).not.toContain('maria@');
    expect((await clienteDe(c, telefone))?.email).toBe('maria@exemplo.com');
  });

  it.each([
    [undefined, 'Informe o e-mail.'],
    [null, 'Informe o e-mail.'],
    ['', 'Informe o e-mail.'],
    ['   ', 'Informe o e-mail.'],
    ['maria.exemplo.com', 'Informe um e-mail válido, por exemplo nome@exemplo.com.'],
    [`${'a'.repeat(250)}@x.com`, 'Informe um e-mail válido, por exemplo nome@exemplo.com.'],
  ])('%j → erro no campo e nada gravado', async (email, mensagem) => {
    const c = await criarCenarioReserva();
    const antes = await contarLinhas(c.s.salaoId);
    expect(await reservar(entradaPublica(c, { email }))).toEqual({ resultado: 'invalido', erros: { email: mensagem } });
    expect(await contarLinhas(c.s.salaoId)).toEqual(antes);
  });

  it('CA-3: nome, telefone, e-mail e aceite inválidos: os quatro erros juntos', async () => {
    const c = await criarCenarioReserva();
    const r = await reservar(entradaPublica(c, { nome: '', telefone: '1', email: '', aceites: {} }));
    expect(r.resultado === 'invalido' && Object.keys(r.erros).sort()).toEqual(['email', 'mensagensReserva', 'nome', 'telefone']);
  });
});

describe('CA-6 e CA-8: telefone já cadastrado', () => {
  it('sucesso e erro iguais aos de um telefone novo, sem o e-mail guardado; o informado substitui', async () => {
    const respostas = [];
    for (const cadastrada of [true, false]) {
      const c = await criarCenarioReserva();
      const telefone = telefoneNovo();
      let id: string | undefined;
      if (cadastrada) {
        id = (await obterPrisma().cliente.create({ data: { salaoId: c.s.salaoId, nome: 'Antiga', telefoneE164: telefone, email: 'guardado@x.com' } })).id;
      }
      const erro = await reservar(entradaPublica(c, { telefone, email: 'x' }));
      const sucesso = await reservar(entradaPublica(c, { telefone, email: 'b@x.com' }));
      respostas.push({ erro, sucesso });
      const depois = await clienteDe(c, telefone);
      expect(depois?.email).toBe('b@x.com');
      if (id) expect(depois?.id).toBe(id);
    }
    expect(respostas[0]).toEqual(respostas[1]);
    expect(respostas[0].sucesso.resultado).toBe('confirmada');
    expect(JSON.stringify(respostas)).not.toMatch(/guardado|@x\.com/);
  });

  it('CA-8: cliente cadastrada sem e-mail passa a ter o informado, com o mesmo id', async () => {
    const c = await criarCenarioReserva();
    const { ativaId, telefoneAtiva } = c.s.clientes;
    expect((await reservar(entradaPublica(c, { telefone: telefoneAtiva, email: 'b@x.com' }))).resultado).toBe('confirmada');
    expect(await clienteDe(c, telefoneAtiva)).toMatchObject({ id: ativaId, email: 'b@x.com' });
  });
});

describe('CA-12: reserva não criada não muda o e-mail', () => {
  it('horário tomado, repetição da mesma chave e limite de futuras', async () => {
    const c = await criarCenarioReserva();
    const telefone = telefoneNovo();
    const chaveRequisicao = randomUUID();
    const primeira = entradaPublica(c, { telefone, email: 'certo@x.com', chaveRequisicao });
    expect((await reservar(primeira)).resultado).toBe('confirmada');
    const guardado = await clienteDe(c, telefone);

    expect(await reservar({ ...primeira, email: 'repetida@x.com' })).toMatchObject({ resultado: 'confirmada', repetida: true });
    expect((await reservar(entradaPublica(c, { telefone, email: 'tomado@x.com' }))).resultado).toBe('reescolher');
    expect(await clienteDe(c, telefone)).toEqual(guardado);

    for (const h of ['11:00', '12:00']) expect((await reservar(entradaPublica(c, { telefone, email: 'certo@x.com', inicio: as(h) }))).resultado).toBe('confirmada');
    const limite = await reservar(entradaPublica(c, { telefone, email: 'limite@x.com', inicio: as('13:00') }));
    expect(['recusado', 'limitado']).toContain(limite.resultado);
    expect(await clienteDe(c, telefone)).toEqual(guardado);
  });
});
