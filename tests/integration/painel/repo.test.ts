import { afterEach, describe, expect, it } from 'vitest';

import { repos } from '@/server/repos';
import { listarServicosPublicos } from '@/server/repos/publico';
import { obterPrisma } from '@/server/repos/db';
import { contextoDeSistema, criarAdminContext, criarPublicoContext } from '@/server/tenant/context';
import { NaoEncontrado } from '@/server/tenant/erros';

import { criarDoisSaloes } from '../../support/factories';
import { definirFuncionamento, instalarContadorDeComandos } from '../../support/reservas';

import { completarPerfil, criarProfissional, criarSalaoNovo, criarServico } from './apoio';

// D-054 T-1: leituras da tela inicial no PostgreSQL. Uma instrução por método, inclusive vazio; isolamento
// entre salões; paridade do "serviço ofertável" com a página pública.

let contador: ReturnType<typeof instalarContadorDeComandos> | null = null;
afterEach(async () => {
  await contador?.encerrar();
  contador = null;
});

describe('fatosDoSalao', () => {
  it('salão novo: tudo ausente; cada fato aparece quando existe, só no próprio salão', async () => {
    const a = await criarSalaoNovo();
    const b = await criarSalaoNovo();
    const NADA = { funcionamento: { definido: false, linhas: [] }, temDescricao: false, temEndereco: false, temContato: false, temFoto: false, temServicoAtivo: false };
    expect(await repos().inicio.fatosDoSalao(a.ctx)).toEqual(NADA);
    await completarPerfil(a.salaoId);
    await criarServico(a.salaoId, 'Corte', []);
    await definirFuncionamento(a.salaoId, { 2: [['09:00', '18:00']] });
    expect(await repos().inicio.fatosDoSalao(a.ctx)).toEqual({
      funcionamento: { definido: true, linhas: [{ diaSemana: 2, inicioMin: 540, fimMin: 1080 }] },
      temDescricao: true,
      temEndereco: true,
      temContato: true,
      temFoto: true,
      temServicoAtivo: true,
    });
    expect(await repos().inicio.fatosDoSalao(b.ctx)).toEqual(NADA);
  });

  it('só telefone também é contato; serviço inativo não conta; salão inexistente → NaoEncontrado', async () => {
    const a = await criarSalaoNovo();
    await obterPrisma().salao.update({ where: { id: a.salaoId }, data: { telefoneE164: '+551134567890' } });
    await criarServico(a.salaoId, 'Antigo', [], false);
    expect(await repos().inicio.fatosDoSalao(a.ctx)).toMatchObject({ temContato: true, temServicoAtivo: false });
    await expect(repos().inicio.fatosDoSalao(contextoDeSistema('00000000-0000-4000-8000-000000000000', 'teste'))).rejects.toBeInstanceOf(NaoEncontrado);
  });
});

describe('executoresDeServicoOfertavel', () => {
  it('só ativos vinculados a serviço ativo; coincide com listarServicosPublicos', async () => {
    const s = await criarSalaoNovo();
    const publicos = () => listarServicosPublicos(criarPublicoContext(s.salaoId, s.slug));
    expect(await repos().inicio.executoresDeServicoOfertavel(s.ctx)).toEqual([]);
    const ana = await criarProfissional(s.salaoId, 'Ana');
    const bia = await criarProfissional(s.salaoId, 'Bia');
    const inativa = await criarProfissional(s.salaoId, 'Carla', false);
    await criarServico(s.salaoId, 'Antigo', [ana], false);
    await criarServico(s.salaoId, 'Só da inativa', [inativa]);
    expect(await repos().inicio.executoresDeServicoOfertavel(s.ctx)).toEqual([]);
    expect(await publicos()).toEqual([]);
    await criarServico(s.salaoId, 'Corte', [ana, inativa]);
    await criarServico(s.salaoId, 'Escova', [ana]);
    expect(await repos().inicio.executoresDeServicoOfertavel(s.ctx)).toEqual([ana]);
    expect((await publicos()).map((x) => x.nome)).toEqual(['Corte', 'Escova']);
    expect(bia).not.toBe(ana);
  });

  it('isolamento entre salões', async () => {
    const { a, b } = await criarDoisSaloes();
    const ids = (await repos().inicio.executoresDeServicoOfertavel(contextoDeSistema(a.salaoId, 'teste'))).sort();
    expect(ids).toEqual([a.gestor.profissionalId!, a.profissional.profissionalId].sort());
    expect(ids).not.toContain(b.profissional.profissionalId);
  });
});

it('contexto que não é de salão é recusado nos dois métodos', async () => {
  const admin = criarAdminContext('00000000-0000-4000-8000-000000000001');
  for (const ctx of [admin, criarPublicoContext('00000000-0000-4000-8000-000000000001', 'x')]) {
    await expect(repos().inicio.fatosDoSalao(ctx as never)).rejects.toThrow();
    await expect(repos().inicio.executoresDeServicoOfertavel(ctx as never)).rejects.toThrow();
  }
});

it('uma instrução SQL por método, vazio ou cheio', async () => {
  const vazio = await criarSalaoNovo();
  const cheio = await criarSalaoNovo();
  const ids = await Promise.all(Array.from({ length: 5 }, (_, i) => criarProfissional(cheio.salaoId, `P${i}`)));
  for (let i = 0; i < 10; i += 1) await criarServico(cheio.salaoId, `S${i}`, ids);
  await completarPerfil(cheio.salaoId);
  contador = instalarContadorDeComandos();
  for (const s of [vazio, cheio]) {
    contador.reiniciar();
    await repos().inicio.fatosDoSalao(s.ctx);
    expect(contador.contar()).toBe(1);
    contador.reiniciar();
    await repos().inicio.executoresDeServicoOfertavel(s.ctx);
    expect(contador.contar()).toBe(1);
  }
});
