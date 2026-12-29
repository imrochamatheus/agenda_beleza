import { beforeEach, describe, expect, it, vi } from 'vitest';

import { remarcarItem } from '@/server/reservas/remarcar';
import type { ResultadoRemarcarVisita } from '@/server/reservas/remarcar-visita';

import { definirFuncionamento, DIA_SEGUINTE, inserirReservaDireta } from '../../../support/reservas';
import { AGORA, conferirDerivados, criarCenario, criarComItens, db, DIA, filaEspia, forcarStatus, itemDe, mensagensDe, reservaDe, sp } from '../alteracao/apoio';

import { linhasDe, pedir } from './apoio';

// D-058 T-4: CA-4, CA-5, CA-7 a CA-12, CA-14 e RN-16, com PostgreSQL real.

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

/** Nada mudou: reserva, itens, mensagens e remarcações iguais ao retrato. */
async function retrato(id: string) {
  return { reserva: await reservaDe(id), mensagens: await mensagensDe(id), linhas: await linhasDe(id) };
}
async function recusa(id: string, pedido: () => Promise<ResultadoRemarcarVisita>, esperado: object) {
  const antes = await retrato(id);
  expect(await pedido()).toEqual(esperado);
  expect(await retrato(id)).toEqual(antes);
}

describe('gravação', () => {
  it('CA-7: dois ativos mudam juntos, o cancelado fica igual, uma revisão, uma mensagem que cita os dois e uma linha', async () => {
    const c = await criarCenario();
    const { id, itens: [a, b, x] } = await criarComItens(c, [{ hora: '10:00' }, { hora: '11:00', servicoId: c.B }, { hora: '12:00', servicoId: c.C, profissionalId: c.bia }]);
    await forcarStatus(id, x, 'cancelado');
    const cancelado = await itemDe(x);
    const antigos = [await itemDe(a), await itemDe(b)];
    const fila = filaEspia();
    const r = await pedir(c, id, [{ itemId: a, hora: '15:00', data: DIA_SEGUINTE, prof: c.bia }, { itemId: b, hora: '14:00', data: DIA_SEGUINTE }], { deps: { enfileirar: fila.enfileirar } });
    expect(r).toMatchObject({ resultado: 'remarcada', revisao: 1 });

    const depois = await reservaDe(id);
    expect(depois).toMatchObject({ revisao: 1, status: 'confirmado', inicio: sp(DIA_SEGUINTE, '14:00') });
    await conferirDerivados(id);
    expect(await itemDe(x)).toEqual(cancelado);
    for (const [k, i] of [await itemDe(a), await itemDe(b)].entries()) {
      expect(i).toMatchObject({ revisao: 1, encaixe: false, precoCentavos: antigos[k].precoCentavos, duracaoMin: antigos[k].duracaoMin, servicoId: antigos[k].servicoId });
    }
    expect(await mensagensDe(id)).toEqual([
      { tipo: 'confirmacao', revisao: 0, estado: 'pendente', reservaItemId: null },
      { tipo: 'remarcacao', revisao: 1, estado: 'pendente', reservaItemId: null },
    ]);
    const [linha, ...resto] = await linhasDe(id);
    expect(resto).toEqual([]);
    expect(linha).toMatchObject({ revisao: 1, criadoEm: AGORA });
    expect((linha.antes as { itemId: string; inicio: string }[]).map((p) => [p.itemId, p.inicio])).toEqual([
      [a, sp(DIA, '10:00').toISOString()],
      [b, sp(DIA, '11:00').toISOString()],
    ]);
    expect((linha.depois as { profissionalId: string; fim: string }[]).map((p) => [p.profissionalId, p.fim])).toEqual([
      [c.bia, sp(DIA_SEGUINTE, '15:30').toISOString()],
      [c.ana, sp(DIA_SEGUINTE, '14:45').toISOString()],
    ]);
    // Uma mensagem e um job de e-mail, cada um com a sua chave.
    expect(fila.chaves()).toEqual([`${id}:remarcacao:1`, linha.id]);
  });

  it('CA-11: troca de lugar entre dois itens com o mesmo profissional', async () => {
    const c = await criarCenario();
    const { id, itens: [a, b] } = await criarComItens(c, [{ hora: '09:00' }, { hora: '09:30', servicoId: c.B }]);
    expect(await pedir(c, id, [{ itemId: a, hora: '09:45' }, { itemId: b, hora: '09:00' }])).toMatchObject({ resultado: 'remarcada' });
    expect([(await itemDe(a)).inicio, (await itemDe(b)).inicio]).toEqual([sp(DIA, '09:45'), sp(DIA, '09:00')]);
    await conferirDerivados(id);
  });

  it('um item pode repetir o valor atual e recebe a revisão nova; encaixe vira false (CA-8)', async () => {
    const c = await criarCenario();
    const { id, itens: [a, b] } = await criarComItens(c, [{ hora: '07:00' }, { hora: '11:00', servicoId: c.B }]);
    expect((await itemDe(a)).encaixe).toBe(true);
    expect(await pedir(c, id, [{ itemId: a, hora: '09:00' }, { itemId: b, hora: '11:00' }])).toMatchObject({ resultado: 'remarcada' });
    expect(await itemDe(a)).toMatchObject({ encaixe: false, revisao: 1 });
    expect(await itemDe(b)).toMatchObject({ inicio: sp(DIA, '11:00'), revisao: 1 });
  });

  it('CA-9/CA-10: sobre o próprio horário e com a duração gravada, não a do cadastro', async () => {
    const c = await criarCenario({ servicoA: { precoCentavos: 10_000, duracaoMin: 60 } });
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '09:00' }]);
    await db().servico.update({ where: { id: c.A }, data: { duracaoMin: 90, precoCentavos: 15_000 } });
    await inserirReservaDireta(c, { inicio: sp(DIA, '10:30'), fim: sp(DIA, '11:30') });
    expect(await pedir(c, id, [{ itemId: a, hora: '09:30' }])).toMatchObject({ resultado: 'remarcada' });
    expect(await itemDe(a)).toMatchObject({ inicio: sp(DIA, '09:30'), fim: sp(DIA, '10:30'), duracaoMin: 60, precoCentavos: 10_000 });
  });

  it('sem consentimento a mensagem nasce nao_enviada; fila fora do ar não desfaz nem lança', async () => {
    const c = await criarCenario();
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }], { mensagens: false });
    const enfileirar = vi.fn().mockRejectedValue(new Error('fila fora'));
    const r = await pedir(c, id, [{ itemId: a, hora: '16:00' }], { deps: { enfileirar } });
    expect(r).toMatchObject({ resultado: 'remarcada' });
    expect((await mensagensDe(id)).find((m) => m.tipo === 'remarcacao')).toMatchObject({ estado: 'nao_enviada' });
    const linhas = erro.mock.calls.map((x) => JSON.parse(String(x[0])) as Record<string, unknown>);
    expect(linhas).toEqual([{ evento: 'remarcacao.fila_indisponivel', em: expect.any(String), salaoId: c.s.salaoId, remarcacaoId: (r as { remarcacaoId: string }).remarcacaoId }]);
    erro.mockRestore();
  });
});

describe('recusas sem efeito', () => {
  it('CA-8: fora da jornada, da grade, do funcionamento, da antecedência e da janela, em bloqueio, ocupado ou sem vínculo', async () => {
    const c = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }]);
    const horario = { resultado: 'horario_indisponivel', causa: 'revalidacao' };
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '19:00' }]), horario);
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '10:05' }]), horario);
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '10:00', data: { ano: 2026, mes: 11, dia: 20 } }]), horario);
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '10:00', data: { ano: 2027, mes: 3, dia: 1 } }]), horario);
    await db().bloqueio.create({ data: { salaoId: c.s.salaoId, profissionalId: null, inicio: sp(DIA, '14:00'), fim: sp(DIA, '15:00') } });
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '14:30' }]), horario);
    await inserirReservaDireta(c, { inicio: sp(DIA, '16:00'), fim: sp(DIA, '16:30') });
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '16:15' }]), horario);
    await definirFuncionamento(c.s.salaoId, { 2: [['09:00', '17:00']] });
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '17:30' }]), horario);

    const oferta = { resultado: 'horario_indisponivel', causa: 'oferta' };
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '11:00', prof: '00000000-0000-4000-8000-000000000000' }]), oferta);
    await db().servicoProfissional.deleteMany({ where: { servicoId: c.A, profissionalId: c.bia } });
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '11:00', prof: c.bia }]), oferta);
  });

  it('itens que se cruzam ou em dias diferentes: entre_itens, nunca a exclusion', async () => {
    const c = await criarCenario();
    const { id, itens: [a, b] } = await criarComItens(c, [{ hora: '10:00' }, { hora: '11:00', servicoId: c.C, profissionalId: c.bia }]);
    const r = { resultado: 'horario_indisponivel', causa: 'entre_itens' };
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '14:00' }, { itemId: b, hora: '14:15', prof: c.bia }]), r);
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '14:00' }, { itemId: b, hora: '15:00', prof: c.bia, data: DIA_SEGUINTE }]), r);
  });

  it('23P01 real (concorrente entre a revalidação e a gravação) é traduzido e desfaz tudo', async () => {
    const c = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }]);
    await recusa(
      id,
      () => pedir(c, id, [{ itemId: a, hora: '14:00' }], { deps: { aposRevalidar: async () => void (await inserirReservaDireta(c, { inicio: sp(DIA, '14:00'), fim: sp(DIA, '14:30') })) } }),
      { resultado: 'horario_indisponivel', causa: '23P01' },
    );
  });

  it('invalido: de outro salão, malformada, cancelada, já iniciada ou anonimizada, inclusive com pedido malformado', async () => {
    const c = await criarCenario();
    const outro = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }]);
    const alvo = [{ itemId: a, hora: '14:00' }];
    const invalido = { resultado: 'invalido' };
    expect(await pedir(outro, id, alvo)).toEqual(invalido);
    expect(await pedir(c, 'x', alvo)).toEqual(invalido);
    await recusa(id, () => pedir(c, id, alvo, { agora: sp(DIA, '10:00') }), invalido);
    await recusa(id, () => pedir(c, id, [], { agora: sp(DIA, '10:00') }), invalido);
    const { clienteId } = await reservaDe(id);
    await db().cliente.update({ where: { id: clienteId }, data: { nome: null, telefoneE164: null, anonimizadaEm: AGORA } });
    await recusa(id, () => pedir(c, id, alvo), invalido);
    const outra = await criarComItens(c, [{ hora: '12:00' }]);
    await forcarStatus(outra.id, outra.itens[0], 'cancelado');
    await recusa(outra.id, () => pedir(c, outra.id, [{ itemId: outra.itens[0], hora: '14:00' }]), invalido);
  });

  it('CA-4/CA-5: prazo (1 ms), salão sem agendar e oferta atual desfeita → so_consulta com a causa', async () => {
    const c = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '14:00' }]);
    const alvo = [{ itemId: a, hora: '17:00' }];
    const so = (causa: string) => ({ resultado: 'so_consulta', causa });
    await recusa(id, () => pedir(c, id, alvo, { agora: new Date(sp(DIA, '12:00').getTime() + 1) }), so('prazo'));
    await recusa(id, () => pedir(c, id, alvo, { deps: { politica: async () => ({ permitido: false, motivo: 'x' }) } }), so('salao'));
    await db().profissional.update({ where: { id: c.ana }, data: { ativo: false } });
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '17:00', prof: c.bia }]), so('oferta'));
    await db().profissional.update({ where: { id: c.ana }, data: { ativo: true } });
    expect(await pedir(c, id, alvo, { agora: sp(DIA, '12:00') })).toMatchObject({ resultado: 'remarcada' });
  });

  it('mudou: pedido malformado, repetido, incompleto ou com item cancelado', async () => {
    const c = await criarCenario();
    const { id, itens: [a, b] } = await criarComItens(c, [{ hora: '10:00' }, { hora: '11:00', servicoId: c.B }]);
    const mudou = { resultado: 'mudou' };
    await recusa(id, () => pedir(c, id, []), mudou);
    await recusa(id, () => pedir(c, id, [{ itemId: 'x', hora: '14:00' }]), mudou);
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '14:00' }, { itemId: a, hora: '15:00' }]), mudou);
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '14:00' }]), mudou);
    await forcarStatus(id, b, 'cancelado');
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '14:00' }, { itemId: b, hora: '15:00' }]), mudou);
  });

  it('RN-16/CA-14: sem_mudanca, repetida (também depois do prazo) e mudou depois da equipe', async () => {
    const c = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }]);
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '10:00' }]), { resultado: 'sem_mudanca' });
    expect(await pedir(c, id, [{ itemId: a, hora: '15:00' }])).toMatchObject({ resultado: 'remarcada' });
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '15:00' }]), { resultado: 'repetida' });
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '15:00' }], { agora: sp(DIA, '14:00') }), { resultado: 'repetida' });
    const e = await remarcarItem(c.ctxEquipe, { reservaId: id, itemId: a, hora: '17:00' }, AGORA, { enfileirar: filaEspia().enfileirar });
    expect(e.resultado).toBe('atualizada');
    await recusa(id, () => pedir(c, id, [{ itemId: a, hora: '16:00' }], { revisao: 1 }), { resultado: 'mudou' });
  });
});
