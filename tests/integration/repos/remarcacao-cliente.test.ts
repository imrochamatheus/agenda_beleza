import { beforeAll, describe, expect, it } from 'vitest';

import { repos } from '@/server/repos';
import { contextoDeSistema } from '@/server/tenant/context';
import { NaoEncontrado } from '@/server/tenant/erros';

import { instalarContadorDeComandos } from '../../support/reservas';
import { AGORA, criarCenario, criarComItens, db, DIA, forcarStatus, sp } from '../reservas/alteracao/apoio';
import type { Cenario } from '../reservas/alteracao/apoio';

// D-058 T-1: leituras e gravação de `reserva_remarcacao_cliente`.
let c: Cenario;
beforeAll(async () => {
  c = await criarCenario();
});
const repo = () => repos().remarcacoesCliente;
const fim = (d: Date, min: number) => new Date(d.getTime() + min * 60_000);

describe('RepoRemarcacaoCliente (D-058)', () => {
  it('lerEstado: itens por início, oferta atual, snapshot e nenhuma identificação da pessoa, em UMA instrução', async () => {
    const { id, itens } = await criarComItens(c, [{ hora: '11:00' }, { hora: '10:00', servicoId: c.B }]);
    await forcarStatus(id, itens[0], 'cancelado');
    const contador = instalarContadorDeComandos();
    try {
      const e = await repo().lerEstado(c.ctxSistema, id, AGORA);
      expect(contador.contar()).toBe(1);
      expect(e).toMatchObject({ reservaId: id, status: 'confirmado', revisao: 0, clienteAnonimizada: false, fuso: 'America/Sao_Paulo', remarcacoesRecentes: [] });
      expect(e!.itens.map((i) => [i.id, i.status])).toEqual([[itens[1], 'confirmado'], [itens[0], 'cancelado']]);
      expect(e!.itens[0]).toMatchObject({ servicoAtivo: true, profissionalNome: 'Ana', profissionalAtivo: true, vinculado: true, inicio: sp(DIA, '10:00'), duracaoMin: 45, precoCentavos: 7000 });
      const cliente = await db().cliente.findUniqueOrThrow({ where: { id: e!.clienteId } });
      const texto = JSON.stringify(e);
      expect(texto).not.toContain(cliente.nome);
      expect(texto).not.toContain(cliente.telefoneE164);
    } finally {
      await contador.encerrar();
    }
  });

  it('lerEstado: malformada, inexistente ou de outro salão → null', async () => {
    const { id } = await criarComItens(c, [{ hora: '12:00' }]);
    const outro = await criarCenario();
    expect(await repo().lerEstado(c.ctxSistema, 'x', AGORA)).toBeNull();
    expect(await repo().lerEstado(outro.ctxSistema, id, AGORA)).toBeNull();
  });

  it('registrar grava o `agora` recebido; as recentes cobrem 2 dias; lerAviso resolve nomes e o gestor confirmado', async () => {
    const { id, itens } = await criarComItens(c, [{ hora: '13:00' }]);
    const base = { itemId: itens[0], servicoId: c.A, profissionalId: c.ana };
    const antes = [{ ...base, inicio: sp(DIA, '13:00'), fim: fim(sp(DIA, '13:00'), 30) }];
    const depois = [{ ...base, profissionalId: c.bia, inicio: sp(DIA, '14:00'), fim: fim(sp(DIA, '14:00'), 30) }];
    const velho = new Date(AGORA.getTime() - 3 * 86_400_000);
    await repo().registrar(c.ctxSistema, { reservaId: id, revisao: 1, antes, depois, agora: velho });
    const r = await repo().registrar(c.ctxSistema, { reservaId: id, revisao: 2, antes, depois, agora: AGORA });
    expect((await db().reservaRemarcacaoCliente.findUniqueOrThrow({ where: { id: r.id } })).criadoEm).toEqual(AGORA);
    expect((await repo().lerEstado(c.ctxSistema, id, AGORA))!.remarcacoesRecentes).toEqual([AGORA]);

    await db().usuario.update({ where: { id: c.s.gestor.usuarioId }, data: { emailConfirmadoEm: AGORA } });
    const gestor = await db().usuario.findUniqueOrThrow({ where: { id: c.s.gestor.usuarioId } });
    expect(await repo().lerAviso(c.ctxSistema, r.id)).toEqual({
      reservaId: id,
      salaoNome: (await db().salao.findUniqueOrThrow({ where: { id: c.s.salaoId } })).nome,
      fuso: 'America/Sao_Paulo',
      gestor: { nome: gestor.nome, email: gestor.email },
      antes: [{ servicoNome: 'A', profissionalNome: 'Ana', inicio: sp(DIA, '13:00'), fim: sp(DIA, '13:30') }],
      depois: [{ servicoNome: 'A', profissionalNome: 'Bia', inicio: sp(DIA, '14:00'), fim: sp(DIA, '14:30') }],
    });
    await db().usuario.update({ where: { id: c.s.gestor.usuarioId }, data: { emailConfirmadoEm: null } });
    expect((await repo().lerAviso(c.ctxSistema, r.id))!.gestor).toBeNull();
  });

  it('lerAviso: malformado, inexistente ou de outro salão → null; jsonb malformado ou id desconhecido → Error', async () => {
    const { id } = await criarComItens(c, [{ hora: '15:00' }]);
    expect(await repo().lerAviso(c.ctxSistema, 'x')).toBeNull();
    const ruim = { salaoId: c.s.salaoId, reservaId: id, depois: [{}], antes: [{}], criadoEm: AGORA };
    const m = await db().reservaRemarcacaoCliente.create({ data: { ...ruim, revisao: 1 } });
    expect(await repo().lerAviso(contextoDeSistema((await criarCenario()).s.salaoId, 't'), m.id)).toBeNull();
    await expect(repo().lerAviso(c.ctxSistema, m.id)).rejects.toThrow('malformado');
    const p = [{ itemId: id, servicoId: id, profissionalId: id, inicio: AGORA.toISOString(), fim: AGORA.toISOString() }];
    const d = await db().reservaRemarcacaoCliente.create({ data: { ...ruim, antes: p, depois: p, revisao: 2 } });
    await expect(repo().lerAviso(c.ctxSistema, d.id)).rejects.toThrow('inexistente');
    await expect(repo().registrar(c.ctxSistema, { reservaId: 'x', revisao: 1, antes: [], depois: [], agora: AGORA })).rejects.toBeInstanceOf(NaoEncontrado);
  });
});
