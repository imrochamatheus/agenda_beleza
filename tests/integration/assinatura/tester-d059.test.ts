import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { iniciarAssinatura } from '@/server/assinatura/assinatura.acao';
import { anonimizarCliente } from '@/server/clientes/clientes.acao';
import { notificacaoSimulada } from '@/server/integrations/mercadopago/webhook-simulado';
import { encerrarPrisma, obterPrisma } from '@/server/repos/db';
import { reservarPelaPagina } from '@/server/reserva-publica/servico';
import { criarReservaManual } from '@/server/reservas/reservas-equipe.acao';
import { cancelarItemAcao, marcarStatusDoItemAcao, remarcarItemAcao } from '@/server/reservas/reservas-status.acao';
import { criarServico, editarServico } from '@/server/servicos/servicos.acao';

import { credencialDoGestor, credencialDoProfissional } from '../../support/auth';
import { substituirAssinatura } from '../../support/assinatura';
import { impressaoDoSalao } from '../../support/politica';
import { definirAssinatura, enfileirar, entradaPublica, itemPublico } from '../../support/reserva-publica';
import { contarLinhas, criarCenarioReserva, sp } from '../../support/reservas';
import type { CenarioReserva } from '../../support/reservas';
import { conectar, telefoneNovo } from '../../support/sql';

import { mp, simDoSalao, vigenteDe } from './apoio-iniciar';
import { enviar } from './apoio-webhook';

// D-059, tester independente: as ações autenticadas com sessão real e entradas VÁLIDAS (a varredura usa entradas
// vazias), com o relógio real, e a liberação pelo webhook (libera-reservas.test.ts usa o retorno do checkout).

const NEGADO = { ok: false, erro: 'acesso_negado', status: 403 };
const daquiADias = (dias: number) => new Date(Date.now() + dias * 86_400_000);
const daquiA = (dias: number) => {
  const d = daquiADias(dias);
  return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1, dia: d.getUTCDate() };
};
const DIA = daquiA(2);
const DATA = `${DIA.ano}-${String(DIA.mes).padStart(2, '0')}-${String(DIA.dia).padStart(2, '0')}`;

let c: pg.Client;
beforeAll(async () => {
  for (const m of ['info', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => {});
  c = await conectar();
});
afterAll(async () => {
  vi.restoreAllMocks();
  await c.end();
  await encerrarPrisma();
});

const manual = (ce: CenarioReserva, hora: string) => ({
  data: DATA,
  itens: [{ servicoId: ce.A, profissionalId: ce.ana, hora }],
  nome: 'Cliente da Equipe',
  telefone: telefoneNovo(),
  aceites: { mensagensReserva: true },
  confirmarEncaixe: 'on',
  chaveRequisicao: randomUUID(),
});
const publica = (ce: CenarioReserva, hora: string) =>
  reservarPelaPagina(entradaPublica(ce, { itens: [itemPublico(ce.A, ce.ana, sp(DIA, hora))] }), new Date(), { enfileirar });
const linhaDe = (id: string) => obterPrisma().reserva.findUniqueOrThrow({ where: { id }, include: { itens: true, mensagens: true } });

describe('D-059: reservas existentes de um salão que ficou sem assinatura', () => {
  it('nada muda nelas; nenhum caminho cria ou remarca; cancelar, status e LGPD funcionam; ao voltar, remarca', async () => {
    const ce = await criarCenarioReserva({ assinatura: 'em_teste' });
    const gestor = await credencialDoGestor(ce.s);
    const profissional = await credencialDoProfissional(ce.s);
    const criar = async (hora: string) => {
      const r = await criarReservaManual.executar(gestor, manual(ce, hora));
      if (!r.ok || r.dados.resultado !== 'criada') throw new Error(JSON.stringify(r));
      const { id, itens } = r.dados.reserva;
      return { reservaId: id, itemId: itens[0].id };
    };
    const [x, y, z] = [await criar('10:00'), await criar('11:00'), await criar('12:00')];

    const antes = await impressaoDoSalao(c, ce.s.salaoId);
    await substituirAssinatura(ce.s.salaoId, null);
    expect(await impressaoDoSalao(c, ce.s.salaoId)).toEqual(antes);

    // Horário livre (15:00) e entradas que em `em_teste` seriam aceitas: só a falta de assinatura explica a recusa.
    expect(await publica(ce, '15:00')).toEqual({ resultado: 'indisponivel' });
    for (const cred of [gestor, profissional]) {
      expect(await criarReservaManual.executar(cred, manual(ce, '15:00'))).toEqual(NEGADO);
      expect(await criarReservaManual.executar(cred, manual(ce, '06:00'))).toEqual(NEGADO); // encaixe confirmado
      expect(await remarcarItemAcao.executar(cred, { ...x, hora: '15:00' })).toEqual(NEGADO);
    }
    expect(await impressaoDoSalao(c, ce.s.salaoId)).toEqual(antes);

    expect(await cancelarItemAcao.executar(profissional, y)).toMatchObject({ ok: true, dados: { resultado: 'atualizada', status: 'cancelado' } });
    expect((await linhaDe(y.reservaId)).mensagens.filter((m) => m.tipo === 'cancelamento')).toHaveLength(1);
    const depois = { agora: sp(DIA, '20:00') };
    const novaSessao = await credencialDoGestor(ce.s, { expiraEm: daquiADias(5) });
    expect(await marcarStatusDoItemAcao.executar(novaSessao, { ...z, destino: 'nao_compareceu' }, depois)).toMatchObject({ ok: true, dados: { status: 'nao_compareceu' } });
    const { clienteId } = await linhaDe(z.reservaId);
    expect(await anonimizarCliente.executar(gestor, { clienteId })).toMatchObject({ ok: true, dados: { resultado: 'anonimizada' } });

    await definirAssinatura(ce.s.salaoId, 'em_teste');
    expect(await remarcarItemAcao.executar(gestor, { ...x, hora: '15:00' })).toMatchObject({ ok: true, dados: { resultado: 'atualizada' } });
  });
});

describe('D-059: do salão sem assinatura à reserva, pelo webhook', () => {
  it('configura com ações reais, assina, autoriza; a notificação do provedor libera público e equipe', async () => {
    const ce = await criarCenarioReserva({ assinatura: null });
    const gestor = await credencialDoGestor(ce.s);
    const profissional = await credencialDoProfissional(ce.s);
    const salaoId = ce.s.salaoId;

    const novo = { nome: 'Corte novo', preco: '80,00', duracao: '30', profissionais: [ce.ana] };
    const criado = await criarServico.executar(gestor, novo);
    if (!criado.ok || criado.dados.resultado !== 'salvo') throw new Error(JSON.stringify(criado));
    expect(await editarServico.executar(gestor, { ...novo, id: criado.dados.servico.id, preco: '90,00' })).toMatchObject({ ok: true, dados: { resultado: 'salvo' } });

    expect(await iniciarAssinatura.executar(profissional, undefined)).toEqual(NEGADO);
    expect(await vigenteDe(salaoId)).toEqual([]);
    expect(await iniciarAssinatura.executar(gestor, undefined)).toMatchObject({ ok: true, dados: { resultado: 'iniciada' } });
    const vazio = await contarLinhas(salaoId);
    expect(await publica(ce, '10:00')).toEqual({ resultado: 'indisponivel' });
    expect(await criarReservaManual.executar(gestor, manual(ce, '10:00'))).toEqual(NEGADO);

    // Notificação antes da autorização: o estado consultado no provedor vale, não o aviso.
    const [sim] = await simDoSalao(salaoId);
    const notificar = async () => {
      const agora = new Date();
      return (await enviar(notificacaoSimulada('assinatura', sim.id, agora, `req-${randomUUID()}`), { agora })).status;
    };
    expect(await notificar()).toBe(200);
    expect((await vigenteDe(salaoId)).map((a) => a.estado)).toEqual(['pendente']);
    expect(await publica(ce, '10:00')).toEqual({ resultado: 'indisponivel' });
    expect(await contarLinhas(salaoId)).toEqual(vazio);

    await mp.autorizar(sim.id, { em: new Date() });
    expect(await notificar()).toBe(200);
    expect((await vigenteDe(salaoId)).map((a) => a.estado)).toEqual(['em_teste']);
    expect((await publica(ce, '10:00')).resultado).toBe('confirmada');
    expect(await criarReservaManual.executar(profissional, manual(ce, '11:00'))).toMatchObject({ ok: true, dados: { resultado: 'criada' } });
    expect((await contarLinhas(salaoId)).reserva).toBe(vazio.reserva + 2);
  });
});
