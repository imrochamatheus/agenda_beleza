import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ROTAS } from '@/config/navegacao';
import { abrirRemarcacao } from '@/server/remarcacao-publica/servico';

import { definirJornada, instalarContadorDeComandos } from '../../support/reservas';
import { impressaoDoSalao } from '../../support/politica';
import { conectar } from '../../support/sql';
import { AGORA, criarCenario, criarComItens, db, DIA, forcarStatus, reservaDe, sp } from '../reservas/alteracao/apoio';
import type { Cenario } from '../reservas/alteracao/apoio';
import { pedir } from '../reservas/visita/apoio';

import { abrir, acessoDe, chave, como, livre, valor } from './apoio';

// D-058 T-6: CA-3, CA-4, CA-5, CA-6, CA-17 e CA-20 pelo serviço (GET), com relógio injetado.

let cliente: pg.Client;
beforeAll(async () => {
  cliente = await conectar();
});
afterAll(async () => {
  await cliente.end();
  vi.restoreAllMocks();
});
beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

const D3 = { ano: 2026, mes: 12, dia: 3 };

describe('CA-3: recusa uniforme', () => {
  it('token ruim, outro salão, cancelada, começada, anonimizada e slug inexistente: a mesma resposta', async () => {
    const c = await criarCenario();
    const outro = await criarCenario();
    const { id } = await criarComItens(c, [{ hora: '10:00' }]);
    const cancelada = await criarComItens(c, [{ hora: '12:00' }]);
    await forcarStatus(cancelada.id, cancelada.itens[0], 'cancelado');
    const anonima = await criarComItens(c, [{ hora: '14:00' }]);
    await db().cliente.update({ where: { id: (await reservaDe(anonima.id)).clienteId }, data: { nome: null, telefoneE164: null, email: null, anonimizadaEm: AGORA } });
    const bom = await acessoDe(c, id);
    const abrirCom = (x: { slug?: string; token?: string }, agora = AGORA) =>
      abrirRemarcacao({ ...bom, ...x, params: {}, ip: 't' }, agora, { limitar: livre });
    const trocado = bom.token.slice(0, -2) + (bom.token.at(-2) === 'A' ? 'B' : 'A') + bom.token.at(-1);
    const respostas = [
      await abrirCom({ token: '' }),
      await abrirCom({ token: 'x'.repeat(43) }),
      await abrirCom({ token: trocado }),
      await abrirCom({ slug: (await acessoDe(outro, id)).slug }),
      await abrirCom({ slug: 'nao-existe' }),
      await abrirCom({ slug: 'painel' }),
      await abrirCom({ token: (await acessoDe(c, cancelada.id)).token }),
      await abrirCom({ token: (await acessoDe(c, anonima.id)).token }),
      await abrirCom({}, sp(DIA, '10:00')),
    ];
    for (const r of respostas) expect(r).toEqual({ visao: { tela: 'invalido' }, slug: '', token: '' });
    expect((await abrirCom({})).visao.tela).toBe('dia');
  });

  it('o limite vem antes do token e nada do banco é lido depois dele; token malformado não lê a reserva', async () => {
    const c = await criarCenario();
    const { id } = await criarComItens(c, [{ hora: '10:00' }]);
    const a = await acessoDe(c, id);
    const contador = instalarContadorDeComandos();
    try {
      const negar = vi.fn(async () => ({ permitido: false as const, reiniciaEm: AGORA }));
      expect(await abrirRemarcacao({ ...a, params: {}, ip: 'x' }, AGORA, { limitar: negar })).toEqual({ visao: { tela: 'limitado' }, ...a });
      expect(await abrirRemarcacao({ slug: a.slug, token: 'ruim', params: {}, ip: 'x' }, AGORA, { limitar: negar })).toEqual({ visao: { tela: 'limitado' }, slug: '', token: '' });
      expect(negar).toHaveBeenCalledWith('x', 'disponibilidade', AGORA);
      expect(contador.contar()).toBe(0);
      await abrirRemarcacao({ slug: a.slug, token: 'ruim', params: {}, ip: 'x' }, AGORA, { limitar: livre });
      expect(contador.contar()).toBe(0);
      // Com o limite de verdade: um comando só, o do contador.
      await abrirRemarcacao({ slug: a.slug, token: 'ruim', params: {}, ip: '203.0.113.9' }, AGORA);
      expect(contador.contar()).toBe(1);
    } finally {
      await contador.encerrar();
    }
  });
});

describe('CA-4 e CA-5: situações', () => {
  it('prazo: 2 h exatas ainda muda; 1 ms depois só consulta, com o telefone do salão', async () => {
    const c = await criarCenario();
    await db().salao.update({ where: { id: c.s.salaoId }, data: { telefoneE164: '+551134567890' } });
    const { id } = await criarComItens(c, [{ hora: '10:00' }]);
    expect((await abrir(c, id, {}, sp(DIA, '08:00'))).tela).toBe('dia');
    const v = como(await abrir(c, id, {}, new Date(sp(DIA, '08:00').getTime() + 1)), 'so_consulta');
    expect(v).toMatchObject({ causa: 'prazo', mudou: false, telefone: '+551134567890', atual: { data: chave() } });
  });

  it('salão suspenso, serviço inativo e item já concluído: a mesma causa genérica', async () => {
    const causas: string[] = [];
    for (const preparar of [
      (c: Cenario) => db().salao.update({ where: { id: c.s.salaoId }, data: { suspensoManualEm: AGORA } }),
      (c: Cenario) => db().servico.update({ where: { id: c.A }, data: { ativo: false } }),
      (c: Cenario) => db().profissional.update({ where: { id: c.ana }, data: { ativo: false } }),
    ]) {
      const c = await criarCenario();
      const { id } = await criarComItens(c, [{ hora: '10:00' }]);
      await preparar(c);
      causas.push(como(await abrir(c, id), 'so_consulta').causa);
    }
    const c = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }, { hora: '11:00', servicoId: c.C }]);
    await forcarStatus(id, a, 'concluido');
    causas.push(como(await abrir(c, id), 'so_consulta').causa);
    expect(causas).toEqual(Array(4).fill('outra'));
  });

  it('limite do dia', async () => {
    const c = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }]);
    for (let k = 0; k < 5; k++) await pedir(c, id, [{ itemId: a, hora: k % 2 ? '10:00' : '15:00' }], { revisao: k });
    expect(como(await abrir(c, id), 'so_consulta').causa).toBe('limite_diario');
  });
});

describe('CA-6 e CA-20: passos', () => {
  it('um serviço: régua na semana da visita, horários com o próprio horário livre e conferência; DTO sem preço nem pessoa', async () => {
    const c = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }]);
    const v1 = como(await abrir(c, id, { s: c.C, alterar: 'servicos' }), 'dia');
    expect(v1).toMatchObject({ servicos: ['A'], faixa: { inicio: '2026-11-27', selecionado: null }, atual: { itens: [{ servicoNome: 'A' }] } });
    const v2 = como(await abrir(c, id, { data: chave() }), 'servico');
    // O lugar da própria reserva e o meio dele estão livres para ela.
    expect(v2.profissionais.find((p) => p.id === c.ana)!.horarios).toEqual(expect.arrayContaining([sp(DIA, '09:30').toISOString(), sp(DIA, '10:00').toISOString()]));
    expect(v2.preSelecionado).toBeNull();
    const v3 = como(await abrir(c, id, { data: chave(D3), h0: valor(c.bia, '14:00', D3) }), 'conferencia');
    expect(v3).toMatchObject({
      igual: false,
      novo: { data: chave(D3), itens: [{ servicoNome: 'A', inicioIso: sp(D3, '14:00').toISOString(), igual: false }] },
      envio: { revisao: 0, itens: [{ itemId: a, valor: valor(c.bia, '14:00', D3) }] },
    });
    const { clienteId } = await reservaDe(id);
    const pessoa = await db().cliente.findUniqueOrThrow({ where: { id: clienteId } });
    for (const v of [v1, v2, v3]) {
      const texto = JSON.stringify(v);
      expect(texto).not.toMatch(/preco|duracao|centavos/i);
      for (const p of [pessoa.nome!, pessoa.telefoneE164!, clienteId, id]) expect(texto).not.toContain(p);
    }
    expect(como(await abrir(c, id, { data: chave(), h0: valor(c.ana, '10:00') }), 'conferencia')).toMatchObject({ igual: true, envio: { itens: [] } });
  });

  it('dois serviços no mesmo dia: o horário atual vem marcado; em outro dia, não; enviar vazio avisa', async () => {
    const c = await criarCenario();
    await definirJornada(c.s.salaoId, c.bia, [['09:00', '19:00']]);
    const { id } = await criarComItens(c, [{ hora: '10:00' }, { hora: '11:00', servicoId: c.C, profissionalId: c.bia }]);
    const v0 = como(await abrir(c, id, { data: chave() }), 'servico');
    expect(v0).toMatchObject({ indice: 0, servicos: ['A', 'C'], pendentes: [1], preSelecionado: valor(c.ana, '10:00') });
    const h0 = valor(c.ana, '15:00');
    const v1 = como(await abrir(c, id, { data: chave(), h0 }), 'servico');
    expect(v1).toMatchObject({ indice: 1, faixa: null, preSelecionado: valor(c.bia, '11:00'), escolhidos: [{ servicoNome: 'A' }] });
    const v2 = como(await abrir(c, id, { data: chave(D3), h0: valor(c.ana, '15:00', D3), enviado: '1' }), 'servico');
    expect(v2).toMatchObject({ indice: 1, preSelecionado: null, aviso: 'sem_selecao' });
    const v3 = como(await abrir(c, id, { data: chave(), h0, h1: valor(c.bia, '11:00') }), 'conferencia');
    expect(v3.novo.itens.map((i) => [i.servicoNome, i.igual])).toEqual([['C', true], ['A', false]]);
    // Horário tomado entre os passos: volta ao serviço, com o aviso.
    await criarComItens(c, [{ hora: '15:00' }]);
    expect(como(await abrir(c, id, { data: chave(), h0, h1: valor(c.bia, '11:00') }), 'servico')).toMatchObject({ indice: 0, aviso: 'horario_indisponivel' });
  });

  it('instruções SQL constantes por passo e nenhuma escrita em 10 aberturas', async () => {
    const c = await criarCenario();
    const um = await criarComItens(c, [{ hora: '10:00' }]);
    const dois = await criarComItens(c, [{ hora: '13:00' }, { hora: '14:00', servicoId: c.C, profissionalId: c.bia }]);
    const antes = await impressaoDoSalao(cliente, c.s.salaoId);
    const passos = (r: string) => [
      [r, {}],
      [r, { data: chave() }],
      [r, { data: chave(D3), h0: valor(c.ana, '15:00', D3) }],
    ] as const;
    const contador = instalarContadorDeComandos();
    const contagens: number[] = [];
    try {
      for (const [r, q] of [...passos(um.id), ...passos(dois.id), [dois.id, { data: chave(D3), h0: valor(c.ana, '15:00', D3), h1: valor(c.bia, '16:00', D3) }] as const]) {
        const acesso = await acessoDe(c, r);
        contador.reiniciar();
        await abrirRemarcacao({ ...acesso, params: q, ip: 't' }, AGORA, { limitar: livre });
        contagens.push(contador.contar());
      }
    } finally {
      await contador.encerrar();
    }
    const [dia, comDia, seguinte] = contagens;
    expect(comDia).toBe(dia + 6);
    // Um serviço: dia, primeiro serviço, conferência; dois: dia, primeiro, segundo, conferência.
    expect(contagens).toEqual([dia, dia + 6, dia, dia, dia + 6, dia, dia]);
    expect(seguinte).toBe(dia);
    expect(dia).toBeLessThanOrEqual(6 + 8);
    for (let i = 0; i < 10; i++) await abrir(c, um.id, { data: chave() });
    expect(await impressaoDoSalao(cliente, c.s.salaoId)).toEqual(antes);
  });

  it('slug antigo abre a mesma reserva, com os links no slug atual', async () => {
    const c = await criarCenario();
    const { id } = await criarComItens(c, [{ hora: '10:00' }]);
    const a = await acessoDe(c, id);
    await db().salaoSlug.updateMany({ where: { salaoId: c.s.salaoId }, data: { atual: false } });
    await db().salaoSlug.create({ data: { salaoId: c.s.salaoId, slug: `${a.slug}-novo`, atual: true } });
    const r = await abrirRemarcacao({ ...a, params: {}, ip: 't' }, AGORA, { limitar: livre });
    expect(r).toMatchObject({ visao: { tela: 'dia' }, slug: `${a.slug}-novo`, token: a.token });
    expect(ROTAS.remarcar(r.slug, r.token)).toContain('-novo/remarcar/');
  });
});
