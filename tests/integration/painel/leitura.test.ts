import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { TABELA_CAPACIDADES } from '@/domain/assinatura';
import { decidirAgendamento } from '@/server/reserva-publica/estado';
import { lerInicio } from '@/server/painel/leitura';
import { obterPrisma } from '@/server/repos/db';
import { criarPublicoContext, criarTenantContext } from '@/server/tenant/context';
import type { TenantContext } from '@/server/tenant/context';

import { aplicarSituacao } from '../../support/politica';
import type { SituacaoDeTeste } from '../../support/politica';
import { definirFuncionamento, definirJornada, instalarContadorDeComandos } from '../../support/reservas';
import { conectar } from '../../support/sql';
import { AGORA, bloquear, criarCenario, ctxDaAna, hora, reservar } from '../agenda/apoio';

import { completarPerfil, criarProfissional, criarSalaoNovo, criarServico, semearAtendimentos } from './apoio';

// D-054 T-2: leitura da tela inicial com o PostgreSQL real (CA-1 a CA-7, CA-11, CA-18, CA-20, CA-21).

/** R-2 do desenho: o módulo real envolvido; só os métodos citados em `falhas` lançam. O banco é o real. */
const falhas = vi.hoisted(() => new Set<string>());
vi.mock('@/server/repos', async (original) => {
  const real = await original<typeof import('@/server/repos')>();
  const envolver = (grupo: string, repo: object) =>
    new Proxy(repo, {
      get(alvo, nome) {
        const valor = Reflect.get(alvo, nome);
        if (!falhas.has(`${grupo}.${String(nome)}`)) return valor;
        return async () => {
          throw new RangeError('detalhe interno com Maria e +5511999990000');
        };
      },
    });
  return {
    ...real,
    repos: () =>
      new Proxy(real.repos(), { get: (alvo, nome) => envolver(String(nome), Reflect.get(alvo, nome) as object) }),
  };
});

let c: pg.Client;
beforeAll(async () => {
  c = await conectar();
});
afterAll(async () => {
  await c.end();
});
afterEach(() => {
  falhas.clear();
  vi.restoreAllMocks();
});

const feitos = async (ctx: TenantContext) =>
  (await lerInicio(ctx, AGORA)).gestor!.passos!.essenciais.map((p) => (p.feito ? 'feito' : (p.causa ?? 'pendente')));

describe('passos com dados reais (CA-1 a CA-6)', () => {
  it('do salão recém-cadastrado ao pronto, e de volta ao desativar a única profissional', async () => {
    const s = await criarSalaoNovo();
    expect(await feitos(s.ctx)).toEqual(['pendente', 'pendente', 'pendente', 'pendente']);
    const ana = await criarProfissional(s.salaoId, 'Ana');
    expect(await feitos(s.ctx)).toEqual(['pendente', 'feito', 'pendente', 'pendente']);
    const corte = await criarServico(s.salaoId, 'Corte', []);
    expect(await feitos(s.ctx)).toEqual(['pendente', 'feito', 'servico_sem_executor', 'pendente']);
    await obterPrisma().servicoProfissional.create({ data: { salaoId: s.salaoId, servicoId: corte, profissionalId: ana } });
    expect(await feitos(s.ctx)).toEqual(['pendente', 'feito', 'feito', 'pendente']);
    await definirJornada(s.salaoId, ana, [['09:00', '18:00']]);
    const pronto = (await lerInicio(s.ctx, AGORA)).gestor!.passos!;
    expect(pronto.configurado).toBe(true);
    expect(pronto.recomendados).toEqual(['perfil', 'funcionamento', 'fotos']);
    await completarPerfil(s.salaoId);
    await definirFuncionamento(s.salaoId, { 2: [['09:00', '18:00']] });
    expect((await lerInicio(s.ctx, AGORA)).gestor!.passos!.recomendados).toEqual([]);
    await aplicarSituacao(s.salaoId, 'pendente');
    expect(await feitos(s.ctx)).toEqual(['assinatura_pendente', 'feito', 'feito', 'feito']);
    await obterPrisma().profissional.update({ where: { id: ana }, data: { ativo: false } });
    expect(await feitos(s.ctx)).toEqual(['assinatura_pendente', 'pendente', 'servico_sem_executor', 'pendente']);
  });

  it('CA-3, CA-4 e CA-5: causas', async () => {
    const s = await criarSalaoNovo();
    const ana = await criarProfissional(s.salaoId, 'Ana');
    const bia = await criarProfissional(s.salaoId, 'Bia');
    const inativa = await criarProfissional(s.salaoId, 'Carla', false);
    const servico = await criarServico(s.salaoId, 'Corte', [inativa]);
    expect(await feitos(s.ctx)).toEqual(['pendente', 'feito', 'servico_sem_executor', 'pendente']);
    await obterPrisma().servicoProfissional.create({ data: { salaoId: s.salaoId, servicoId: servico, profissionalId: ana } });
    await definirJornada(s.salaoId, bia, [['09:00', '18:00']]);
    expect(await feitos(s.ctx)).toEqual(['pendente', 'feito', 'feito', 'jornada_sem_executor']);
    await definirJornada(s.salaoId, ana, [['09:00', '12:00']]);
    expect(await feitos(s.ctx)).toEqual(['pendente', 'feito', 'feito', 'feito']);
    await definirFuncionamento(s.salaoId, { 2: [['14:00', '18:00']] });
    expect(await feitos(s.ctx)).toEqual(['pendente', 'feito', 'feito', 'fora_do_funcionamento']);
    await definirFuncionamento(s.salaoId, {});
    expect(await feitos(s.ctx)).toEqual(['pendente', 'feito', 'feito', 'fora_do_funcionamento']);
  });
});

describe('CA-7: as nove situações coincidem com a página pública', () => {
  it.each<SituacaoDeTeste>([
    'sem_assinatura', 'pendente', 'em_teste', 'ativa', 'em_carencia', 'cancelada', 'suspensa', 'encerrada', 'manual', 'cancelada_vencida',
  ])('%s', async (situacao) => {
    const ce = await criarCenario();
    await aplicarSituacao(ce.s.salaoId, situacao);
    const agora = new Date();
    const d = await lerInicio(ce.ctxEquipe, agora);
    const esperada = situacao === 'cancelada_vencida' ? 'encerrada' : situacao;
    expect(d.estado!.estado).toBe(esperada);
    expect(d.estado!.capacidades).toEqual(TABELA_CAPACIDADES[esperada]);
    const passos = d.gestor!.passos!;
    const publico = await decidirAgendamento(criarPublicoContext(ce.s.salaoId, ce.s.slugAtual), agora);
    const temServico = passos.essenciais.find((p) => p.chave === 'servico')!.feito;
    expect(d.estado!.capacidades.agendar && temServico).toBe(publico.disponivel);
    expect(passos.essenciais[0]).toMatchObject({ chave: 'assinatura', feito: !['sem_assinatura', 'pendente'].includes(situacao) });
  });
});

describe('papéis (RN-2, RN-3, RN-14)', () => {
  it('profissional: só a própria agenda e a própria jornada; nada do gestor é lido', async () => {
    const ce = await criarCenario();
    await reservar(c, ce, { profissionalId: ce.ana, inicio: hora('14:00') });
    await reservar(c, ce, { profissionalId: ce.bia, inicio: hora('14:00') });
    const d = await lerInicio(ctxDaAna(ce), AGORA);
    expect(d.gestor).toBeNull();
    expect(d.proprio).toEqual({ profissionalId: ce.ana, temJornada: true });
    expect(d.vista.colunas.map((x) => x.id)).toEqual([ce.ana]);
    await definirJornada(ce.s.salaoId, ce.ana, []);
    expect((await lerInicio(ctxDaAna(ce), AGORA)).proprio!.temJornada).toBe(false);
  });

  it('gestor que atende continua gestor; perfil inativo não é "sem jornada"; sem perfil, proprio null', async () => {
    const ce = await criarCenario();
    const atende = criarTenantContext({ usuarioId: ce.s.gestor.usuarioId, papel: 'gestor', salaoId: ce.s.salaoId, profissionalId: ce.bia });
    const d = await lerInicio(atende, AGORA);
    expect(d.gestor!.slug).toBe(ce.s.slugAtual);
    expect(d.proprio).toEqual({ profissionalId: ce.bia, temJornada: false });
    await definirJornada(ce.s.salaoId, ce.bia, [['09:00', '10:00']]);
    expect((await lerInicio(atende, AGORA)).proprio!.temJornada).toBe(true);
    await obterPrisma().profissional.update({ where: { id: ce.bia }, data: { ativo: false } });
    expect((await lerInicio(atende, AGORA)).proprio!.temJornada).toBeNull();
    expect((await lerInicio(ce.ctxEquipe, AGORA)).proprio).toBeNull();
  });
});

describe('CA-11: hoje é o dia do salão', () => {
  it.each([
    ['America/Manaus', '2026-12-02T03:30:00Z', '2026-12-01'],
    ['America/Manaus', '2026-12-02T04:00:00Z', '2026-12-02'],
    ['America/Noronha', '2026-12-02T01:59:00Z', '2026-12-01'],
    ['America/Noronha', '2026-12-02T02:00:00Z', '2026-12-02'],
  ])('%s em %s → %s', async (fuso, instante, dia) => {
    const s = await criarSalaoNovo({ fuso });
    const d = await lerInicio(s.ctx, new Date(instante));
    expect(d.vista.dias.map((x) => x.iso)).toEqual([dia]);
    expect(d.vista.fuso).toBe(fuso);
  });
});

it('bloqueio do salão chega mesmo sem coluna nenhuma (D-4)', async () => {
  const s = await criarSalaoNovo();
  const id = await bloquear(c, s.salaoId, { profissionalId: null, inicio: hora('14:00'), fim: hora('16:00'), motivo: 'Dedetização' });
  const { vista } = await lerInicio(s.ctx, AGORA);
  expect(vista.colunas).toEqual([]);
  expect(vista.bloqueiosDoSalao).toEqual([{ id, profissionalId: null, inicio: hora('14:00'), fim: hora('16:00'), motivo: 'Dedetização' }]);
});

describe('CA-20: instruções SQL constantes por papel', () => {
  async function medir(ctx: TenantContext): Promise<number> {
    const contador = instalarContadorDeComandos();
    try {
      await lerInicio(ctx, AGORA);
      return contador.contar();
    } finally {
      await contador.encerrar();
    }
  }

  it('gestor 11 (agenda 6 + estado 1 + blocos 4) e profissional 8 (6 + 1 + 1), de 0 a 20 profissionais, 50 serviços e 100 atendimentos', async () => {
    const contagens: { gestor: number; profissional: number }[] = [];
    for (const [profissionais, servicos, atendimentos] of [[0, 0, 0], [1, 1, 1], [20, 50, 100]] as const) {
      const s = await criarSalaoNovo();
      const ids: string[] = [];
      for (let i = 0; i < profissionais; i += 1) ids.push(await criarProfissional(s.salaoId, `P${i}`));
      for (const id of ids) await definirJornada(s.salaoId, id, [['09:00', '12:00'], ['13:00', '18:00']]);
      let servicoId = '';
      for (let i = 0; i < servicos; i += 1) servicoId = await criarServico(s.salaoId, `S${i}`, ids);
      if (atendimentos > 0) {
        await semearAtendimentos(c, { salaoId: s.salaoId, profissionalId: ids[0], servicoId, inicio: hora('14:00'), n: atendimentos });
      }
      // No salão sem ninguém, o papel profissional usa um perfil inexistente: as leituras são as mesmas.
      const profissionalId = ids[0] ?? '00000000-0000-4000-8000-000000000000';
      const profissional = criarTenantContext({ usuarioId: s.usuarioId, papel: 'profissional', salaoId: s.salaoId, profissionalId });
      contagens.push({ gestor: await medir(s.ctx), profissional: await medir(profissional) });
    }
    expect(contagens).toEqual([
      { gestor: 11, profissional: 8 },
      { gestor: 11, profissional: 8 },
      { gestor: 11, profissional: 8 },
    ]);
  });
});

describe('CA-21: falha de uma leitura não derruba a página', () => {
  async function comFalha(ctx: TenantContext, ...metodos: string[]) {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const m of metodos) falhas.add(m);
    const d = await lerInicio(ctx, AGORA);
    const logs = aviso.mock.calls.map((x) => String(x[0]));
    return { d, logs };
  }

  it.each([
    ['inicio.fatosDoSalao', 'passos'],
    ['inicio.executoresDeServicoOfertavel', 'passos'],
    ['agenda.listarJornadas', null],
    ['saloes.slugAtual', 'slug'],
    ['assinaturas.lerEstadoBruto', 'estado'],
  ])('%s', async (metodo, leitura) => {
    const ce = await criarCenario();
    await reservar(c, ce, { profissionalId: ce.ana, inicio: hora('14:00') });
    if (leitura === null) {
      // A agenda também lê as jornadas: a falha dela se propaga, como em /painel/agenda.
      falhas.add(metodo);
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      await expect(lerInicio(ce.ctxEquipe, AGORA)).rejects.toThrow(RangeError);
      return;
    }
    const { d, logs } = await comFalha(ce.ctxEquipe, metodo);
    expect(d.vista.colunas[0].blocos).toHaveLength(1);
    expect(d.estado === null).toBe(leitura === 'estado');
    expect(d.gestor!.slug).toBe(leitura === 'slug' ? null : ce.s.slugAtual);
    expect(d.gestor!.passos === null).toBe(leitura !== 'slug');
    expect(logs).toEqual([JSON.stringify({ evento: 'painel.leitura_falhou', leitura, salaoId: ce.s.salaoId, erro: 'RangeError' })]);
  });

  it('jornada do profissional: não se afirma que falta cadastrar', async () => {
    const ce = await criarCenario();
    await definirJornada(ce.s.salaoId, ce.ana, []);
    const { d, logs } = await comFalha(ctxDaAna(ce), 'jornadas.listarDoProfissional');
    expect(d.proprio).toEqual({ profissionalId: ce.ana, temJornada: null });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain('"leitura":"jornada"');
    expect(logs[0]).not.toMatch(/Maria|55119/);
  });

  it('a falha da agenda se propaga', async () => {
    const ce = await criarCenario();
    falhas.add('agenda.listarAgenda');
    await expect(lerInicio(ce.ctxEquipe, AGORA)).rejects.toThrow(RangeError);
  });
});
