import { randomUUID } from 'node:crypto';

import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { VERSAO_TERMOS } from '@/config/termos';
import { janelaDoLembrete } from '@/server/mensagens/prazo-lembrete';
import { repos } from '@/server/repos';
import { obterPrisma } from '@/server/repos/db';
import { cancelarItem } from '@/server/reservas/cancelar';
import { cancelarTodos } from '@/server/reservas/cancelar-todos';
import { criarReserva } from '@/server/reservas/criar-reserva';
import { criarDecisorDeEncaixe } from '@/server/reservas/decisor-encaixe';
import { remarcarItem } from '@/server/reservas/remarcar';

import { anonimizarCliente, criarMensagem, lerMensagem, registrarConsentimento } from '../../support/mensagens';
import type { EstadoMsg } from '../../support/mensagens';
import { conectar, telefoneNovo } from '../../support/sql';
import { AGORA, criarCenario, filaEspia, itemDe, reservaDe, sp } from '../reservas/alteracao/apoio';
import type { Cenario, ItemNovo } from '../reservas/alteracao/apoio';

import { ctxDo, registrar } from './apoio';
import { A, antes, cenarioParaLembrar, DIA_MS, H, inicioNovo, lembretesDe, varrer } from './apoio-lembretes';

// D-056: varredura e registro do lembrete contra o PostgreSQL real. Os casos de remarcação e cancelamento
// usam os serviços reais (criarReserva, remarcarItem, cancelarItem, cancelarTodos), com relógio injetado.

let c: pg.Client;
beforeAll(async () => {
  c = await conectar();
});
afterAll(async () => {
  await c.end();
  vi.restoreAllMocks();
});
beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const MIN = 60_000;
const D = (dia: number, mes = 11) => ({ ano: 2026, mes, dia });

/** Reserva real, em modo encaixe, marcada em `quando`. Devolve os ids na ordem pedida. */
async function marcar(ce: Cenario, itens: readonly ItemNovo[], quando = AGORA) {
  const r = await criarReserva(
    ce.ctxEquipe,
    {
      itens: itens.map((i) => ({ servicoId: i.servicoId ?? ce.A, profissionalId: i.profissionalId ?? ce.ana, inicio: sp(i.data!, i.hora) })),
      cliente: { nome: 'Cliente de Teste', telefone: telefoneNovo(), email: 'cliente@exemplo.test' },
      aceites: { mensagensReserva: true },
      modo: 'encaixe',
      agora: quando,
    },
    { decidirEncaixe: criarDecisorDeEncaixe(true), consentimentoOpcional: true },
  );
  if (r.resultado !== 'criada') throw new Error(`não criada: ${r.resultado}`);
  const porServico = new Map(r.reserva.itens.map((i) => [i.servicoId.toLowerCase(), i.id]));
  return { id: r.reserva.id, itens: itens.map((i) => porServico.get((i.servicoId ?? ce.A).toLowerCase())!) };
}
const remarcar = async (ce: Cenario, reservaId: string, itemId: string, data: string, hora: string, quando: Date) => {
  const r = await remarcarItem(ce.ctxEquipe, { reservaId, itemId, data, hora, confirmarEncaixe: true }, quando, { enfileirar: filaEspia().enfileirar });
  expect(r.resultado).toBe('atualizada');
};
const cancelar = async (ce: Cenario, reservaId: string, itemId: string, quando: Date) => {
  const r = await cancelarItem(ce.ctxEquipe, { reservaId, itemId }, quando, { enfileirar: filaEspia().enfileirar });
  expect(r.resultado).toBe('atualizada');
};
const revisoes = async (reservaId: string) => (await lembretesDe(reservaId)).map((m) => [m.revisao, m.estado]);
/** Varre de `de` a `ate`, a cada `passo`. */
async function varrerAte(de: Date, ate: Date, passo = 30 * MIN) {
  for (let t = de.getTime(); t <= ate.getTime(); t += passo) await varrer(new Date(t));
}

describe('janela (CA-1, CA-2, CA-3, CA-4)', () => {
  it('CA-1: 24 h exatas antes cria pendente, sem item, com telefone, e enfileira com a chave; 24 h + 1 ms, nada', async () => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio });
    const fila = filaEspia();
    await varrer(antes(inicio, A + 1), { enfileirar: fila.enfileirar });
    expect(await lembretesDe(s.reservaId)).toEqual([]);
    const agora = antes(inicio, A);
    expect(await varrer(agora, { enfileirar: fila.enfileirar })).toEqual({ examinadas: 1, registradas: 1, ignoradas: 0, falhas: 0 });
    const [m, ...resto] = await lembretesDe(s.reservaId);
    expect(resto).toEqual([]);
    expect(m).toMatchObject({ salaoId: s.salaoId, revisao: 0, estado: 'pendente', destinatarioE164: s.telefone, parametros: null, criadoEm: agora });
    expect(fila.chaves()).toEqual([`${s.reservaId}:lembrete:0`]);
    // de novo, 5 min depois: já lembrada
    expect(await varrer(new Date(agora.getTime() + 5 * MIN), { enfileirar: fila.enfileirar })).toMatchObject({ examinadas: 0 });
    expect(fila.total()).toBe(1);
  });

  it('CA-2: 21 h + 1 ms antes ainda cria; 21 h exatas não, nem depois', async () => {
    const i1 = inicioNovo();
    const s1 = await cenarioParaLembrar({ inicio: i1 });
    await varrer(antes(i1, 21 * H + 1));
    expect(await revisoes(s1.reservaId)).toEqual([[0, 'pendente']]);
    const i2 = inicioNovo();
    const s2 = await cenarioParaLembrar({ inicio: i2 });
    await varrerAte(antes(i2, 21 * H), i2, H);
    expect(await lembretesDe(s2.reservaId)).toEqual([]);
  });

  it('CA-3: com antecedência de 1 ou 2 h, 1 ms antes do início cria; no início ou depois, nunca', async () => {
    for (const antecedenciaMs of [H, 2 * H]) {
      const inicio = inicioNovo();
      const s = await cenarioParaLembrar({ inicio });
      await varrer(inicio, { antecedenciaMs });
      await varrer(new Date(inicio.getTime() + H), { antecedenciaMs });
      expect(await lembretesDe(s.reservaId)).toEqual([]);
      await varrer(antes(inicio, 1), { antecedenciaMs });
      expect(await revisoes(s.reservaId)).toEqual([[0, 'pendente']]);
    }
  });

  it('CA-4: worker de volta 22 h antes recupera; 20 h antes, não', async () => {
    const i1 = inicioNovo();
    const s1 = await cenarioParaLembrar({ inicio: i1 });
    await varrer(antes(i1, 22 * H));
    expect(await revisoes(s1.reservaId)).toEqual([[0, 'pendente']]);
    const i2 = inicioNovo();
    const s2 = await cenarioParaLembrar({ inicio: i2 });
    await varrer(antes(i2, 20 * H));
    expect(await lembretesDe(s2.reservaId)).toEqual([]);
  });
});

describe('em cima da hora (CA-5, CA-6)', () => {
  it('CA-5: criarReserva grava atualizado_em com o relógio injetado; marcada 27 h antes cria, 26 h, 10 h e 1 h não', async () => {
    const ce = await criarCenario();
    // AGORA = 20/11 09:00 local.
    const r27 = await marcar(ce, [{ hora: '12:00', data: D(21) }]);
    const r26 = await marcar(ce, [{ hora: '11:00', data: D(21) }]);
    const r10 = await marcar(ce, [{ hora: '19:00', data: D(20) }]);
    const r1 = await marcar(ce, [{ hora: '10:00', data: D(20) }]);
    expect((await itemDe(r27.itens[0])).atualizadoEm).toEqual(AGORA);
    await varrerAte(AGORA, sp(D(21), '12:00'));
    expect(await revisoes(r27.id)).toEqual([[0, 'pendente']]);
    for (const r of [r26, r10, r1]) expect(await lembretesDe(r.id)).toEqual([]);
  });

  it('CA-5: limite de 1 ms (27 h exatas entra; 27 h menos 1 ms, não)', async () => {
    const i1 = inicioNovo();
    const no = await cenarioParaLembrar({ inicio: i1, itensAtualizadosEm: antes(i1, 27 * H) });
    await varrer(antes(i1, A));
    expect(await revisoes(no.reservaId)).toEqual([[0, 'pendente']]);
    const i2 = inicioNovo();
    const depois = await cenarioParaLembrar({ inicio: i2, itensAtualizadosEm: antes(i2, 27 * H - 1) });
    await varrer(antes(i2, A));
    expect(await lembretesDe(depois.reservaId)).toEqual([]);
  });

  it('CA-6: um dos dois itens remarcado 25 h antes tira o lembrete da reserva', async () => {
    const ce = await criarCenario();
    const r = await marcar(ce, [{ hora: '10:00', data: D(1, 12) }, { servicoId: ce.B, hora: '11:00', data: D(1, 12) }]);
    const inicio = sp(D(1, 12), '10:00');
    await remarcar(ce, r.id, r.itens[1], '2026-12-01', '15:00', antes(inicio, 25 * H));
    await varrerAte(antes(inicio, A), inicio);
    expect(await lembretesDe(r.id)).toEqual([]);
  });
});

describe('remarcação (CA-7, CA-8, CA-9, CA-10, CA-11)', () => {
  it('CA-7: remarcada antes do lembrete: um só, na data nova, com a revisão nova', async () => {
    const ce = await criarCenario();
    const r = await marcar(ce, [{ hora: '10:00', data: D(2, 12) }]);
    await remarcar(ce, r.id, r.itens[0], '2026-12-12', '14:00', sp(D(25), '09:00'));
    await varrer(sp(D(1, 12), '10:00'));
    expect(await lembretesDe(r.id)).toEqual([]);
    await varrer(sp(D(11, 12), '14:00'));
    expect(await revisoes(r.id)).toEqual([[1, 'pendente']]);
  });

  it('CA-8: depois do lembrete enviado, remarcada para longe: segundo lembrete (rev. 1), e só ele', async () => {
    const ce = await criarCenario();
    const r = await marcar(ce, [{ hora: '11:00', data: D(3, 12) }]);
    await varrer(sp(D(2, 12), '11:00'));
    const [primeiro] = await lembretesDe(r.id);
    await obterPrisma().mensagem.update({ where: { id: primeiro.id }, data: { estado: 'enviada' } });
    await remarcar(ce, r.id, r.itens[0], '2026-12-13', '11:00', sp(D(2, 12), '12:00'));
    await varrer(sp(D(2, 12), '12:05'));
    expect(await revisoes(r.id)).toEqual([[0, 'enviada']]);
    await varrerAte(sp(D(12, 12), '10:00'), sp(D(13, 12), '11:00'), H);
    expect(await revisoes(r.id)).toEqual([[0, 'enviada'], [1, 'pendente']]);
  });

  it('CA-9: depois do lembrete, remarcada para menos de 27 h: não há segundo', async () => {
    const ce = await criarCenario();
    const r = await marcar(ce, [{ hora: '11:00', data: D(4, 12) }]);
    await varrer(sp(D(3, 12), '11:00'));
    await remarcar(ce, r.id, r.itens[0], '2026-12-04', '14:30', sp(D(3, 12), '12:00'));
    await varrerAte(sp(D(3, 12), '12:00'), sp(D(4, 12), '14:30'));
    expect(await revisoes(r.id)).toEqual([[0, 'substituida']]);
  });

  it('CA-10: remarcar substitui o lembrete pendente na mesma transação', async () => {
    const ce = await criarCenario();
    const r = await marcar(ce, [{ hora: '12:00', data: D(5, 12) }]);
    await varrer(sp(D(4, 12), '12:00'));
    expect(await revisoes(r.id)).toEqual([[0, 'pendente']]);
    await remarcar(ce, r.id, r.itens[0], '2026-12-20', '12:00', sp(D(4, 12), '12:01'));
    const [m] = await lembretesDe(r.id);
    expect(m).toMatchObject({ estado: 'substituida', erroCodigo: 'substituida', destinatarioE164: null });
  });

  it('CA-11: remarcada entre listar e registrar: nada gravado hoje e o lembrete sai na véspera da data nova', async () => {
    const ce = await criarCenario();
    const r = await marcar(ce, [{ hora: '10:00', data: D(7, 12) }]);
    const agora = sp(D(6, 12), '10:00');
    const fila = filaEspia();
    let vezes = 0;
    await varrer(agora, {
      enfileirar: fila.enfileirar,
      aposListar: async (id) => {
        if (id !== r.id) return;
        vezes += 1;
        await remarcar(ce, r.id, r.itens[0], '2027-01-06', '10:00', agora);
      },
    });
    expect(vezes).toBe(1);
    expect(await lembretesDe(r.id)).toEqual([]);
    expect(fila.total()).toBe(0);
    await varrer(sp({ ano: 2027, mes: 1, dia: 5 }, '10:00'));
    expect(await revisoes(r.id)).toEqual([[1, 'pendente']]);
  });
});

describe('cancelamento (CA-12, CA-13, CA-14)', () => {
  it('CA-12: cancelar um item mantém o lembrete pendente e não gera outro', async () => {
    const ce = await criarCenario();
    const r = await marcar(ce, [
      { hora: '09:00', data: D(8, 12) },
      { servicoId: ce.B, hora: '10:00', data: D(8, 12) },
      { servicoId: ce.C, hora: '11:00', data: D(8, 12) },
    ]);
    await varrer(sp(D(7, 12), '09:00'));
    await cancelar(ce, r.id, r.itens[1], sp(D(7, 12), '09:01'));
    expect(await revisoes(r.id)).toEqual([[0, 'pendente']]);
    await varrerAte(sp(D(7, 12), '09:05'), sp(D(8, 12), '09:00'));
    expect(await revisoes(r.id)).toEqual([[0, 'pendente']]);
  });

  it('CA-13: primeiro item cancelado antes da janela: a referência passa a ser o próximo confirmado', async () => {
    const ce = await criarCenario();
    const r = await marcar(ce, [{ hora: '09:00', data: D(9, 12) }, { servicoId: ce.B, hora: '15:00', data: D(9, 12) }]);
    await cancelar(ce, r.id, r.itens[0], sp(D(7, 12), '09:00'));
    expect((await reservaDe(r.id)).inicio).toEqual(sp(D(9, 12), '15:00'));
    await varrerAte(sp(D(8, 12), '09:00'), sp(D(8, 12), '14:59'));
    expect(await lembretesDe(r.id)).toEqual([]);
    await varrer(sp(D(8, 12), '15:00'));
    expect(await revisoes(r.id)).toEqual([[0, 'pendente']]);
  });

  it('CA-14: tudo cancelado antes da varredura, ou entre listar e registrar: nenhuma linha', async () => {
    const ce = await criarCenario();
    const agora = sp(D(9, 12), '10:00');
    const a = await marcar(ce, [{ hora: '10:00', data: D(10, 12) }]);
    const b = await marcar(ce, [{ profissionalId: ce.bia, hora: '10:00', data: D(10, 12) }]);
    const tudo = (reservaId: string) => cancelarTodos(ce.ctxEquipe, { reservaId }, agora, { enfileirar: filaEspia().enfileirar });
    await tudo(a.id);
    let vezes = 0;
    await varrer(agora, {
      aposListar: async (id) => {
        expect(id).not.toBe(a.id);
        if (id !== b.id) return;
        vezes += 1;
        await tudo(b.id);
      },
    });
    expect(vezes).toBe(1);
    expect([await lembretesDe(a.id), await lembretesDe(b.id)]).toEqual([[], []]);
  });

  it('CA-14: cancelada com o lembrete pendente: substituida', async () => {
    const ce = await criarCenario();
    const r = await marcar(ce, [{ hora: '10:00', data: D(11, 12) }]);
    await varrer(sp(D(10, 12), '10:00'));
    await cancelarTodos(ce.ctxEquipe, { reservaId: r.id }, sp(D(10, 12), '10:01'), { enfileirar: filaEspia().enfileirar });
    expect(await revisoes(r.id)).toEqual([[0, 'substituida']]);
  });
});

describe('consentimento e anonimização (CA-19 a CA-22, CA-32)', () => {
  it('CA-19: só o aceite antigo: nao_enviada com motivo próprio, sem telefone nem job; as outras mensagens seguem saindo', async () => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio, revisao: 1, versaoTermos: '2026-12-29-provisorio' });
    const fila = filaEspia();
    await varrer(antes(inicio, A), { enfileirar: fila.enfileirar });
    const [m] = await lembretesDe(s.reservaId);
    expect(m).toMatchObject({ estado: 'nao_enviada', erroCodigo: 'sem_consentimento_lembrete', destinatarioE164: null });
    expect(fila.total()).toBe(0);
    expect((await registrar(s, 'remarcacao')).estado).toBe('pendente');
    // já decidida: não ocupa os próximos lotes (RN-4)
    expect(await varrer(antes(inicio, A - 5 * MIN))).toMatchObject({ examinadas: 0 });
  });

  it('CA-20: um aceite novo da mesma cliente libera as reservas dela ainda sem lembrete', async () => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio, versaoTermos: '2026-12-29-provisorio' });
    await registrarConsentimento(s.salaoId, s.clienteId, 'mensagens_reserva', true, VERSAO_TERMOS);
    await varrer(antes(inicio, A));
    expect(await revisoes(s.reservaId)).toEqual([[0, 'pendente']]);
  });

  it.each([
    ['2026-12-31-provisorio', true],
    ['2027-03-01', true],
    ['2026-12-29-provisorio', false],
    ['versao-de-teste', false],
    ['v1', false],
  ])('CA-21: aceite %s vale para o lembrete: %s', async (versaoTermos, vale) => {
    const s = await cenarioParaLembrar({ inicio: inicioNovo(), versaoTermos });
    const r = await repos().mensagens.contextoDeRegistro(ctxDo(s), s.reservaId);
    expect(r).toMatchObject({ consentimentoMensagens: true, consentimentoLembrete: vale });
  });

  it('CA-21: aceite novo só do convite de avaliação não vale para o lembrete', async () => {
    const s = await cenarioParaLembrar({ inicio: inicioNovo(), consentimentoMensagens: false, consentimentoConvite: true });
    expect(await repos().mensagens.contextoDeRegistro(ctxDo(s), s.reservaId)).toMatchObject({ consentimentoConvite: true, consentimentoLembrete: false });
  });

  it('CA-22: anonimizada antes do registro nasce cancelada_anonimizacao, sem telefone e sem job', async () => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio });
    await anonimizarCliente(s.clienteId);
    const fila = filaEspia();
    await varrer(antes(inicio, A), { enfileirar: fila.enfileirar });
    expect((await lembretesDe(s.reservaId))[0]).toMatchObject({ estado: 'cancelada_anonimizacao', erroCodigo: null, destinatarioE164: null });
    expect(fila.total()).toBe(0);
  });
});

describe('salões, fusos e lote (CA-24, CA-25, CA-27)', () => {
  it('CA-24/CA-25: o mesmo instante em três fusos entra na mesma varredura, cada mensagem no próprio salão', async () => {
    const inicio = new Date(inicioNovo().getTime() - 9.5 * H); // 03:30Z
    const fusos = ['America/Sao_Paulo', 'America/Manaus', 'America/Noronha'];
    const saloes = [];
    for (const fuso of fusos) saloes.push(await cenarioParaLembrar({ inicio, fuso }));
    expect(await varrer(antes(inicio, A))).toEqual({ examinadas: 3, registradas: 3, ignoradas: 0, falhas: 0 });
    for (const s of saloes) {
      const [m] = await lembretesDe(s.reservaId);
      expect(m).toMatchObject({ salaoId: s.salaoId, estado: 'pendente', destinatarioE164: s.telefone });
    }
  });

  it('CA-25: salão suspenso também lembra; a reserva de outro salão não é candidata no contexto errado', async () => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio });
    const outro = await cenarioParaLembrar({ inicio: inicioNovo() });
    await obterPrisma().salao.update({ where: { id: s.salaoId }, data: { suspensoManualEm: new Date() } });
    const j = janelaDoLembrete(antes(inicio, A), A);
    expect(await repos().mensagens.revisaoParaLembrete(ctxDo(outro), s.reservaId, j)).toBeNull();
    expect(await repos().mensagens.revisaoParaLembrete(ctxDo(s), s.reservaId, j)).toBe(0);
    await expect(repos().mensagens.revisaoParaLembrete(ctxDo(s), 'nao-uuid', j)).rejects.toMatchObject({ name: 'NaoEncontrado' });
    await varrer(antes(inicio, A));
    expect(await revisoes(s.reservaId)).toEqual([[0, 'pendente']]);
  });

  it.each(['enviada', 'falhou', 'nao_enviada', 'substituida'] as EstadoMsg[])('RN-4: lembrete %s na mesma revisão exclui a reserva', async (estado) => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio });
    await criarMensagem({ salaoId: s.salaoId, reservaId: s.reservaId, tipo: 'lembrete', estado });
    expect(await varrer(antes(inicio, A))).toMatchObject({ examinadas: 0 });
  });

  it('CA-27: a falha de uma reserva não impede as outras, o log só tem ids e a próxima varredura a recupera', async () => {
    const inicio = inicioNovo();
    const s: Awaited<ReturnType<typeof cenarioParaLembrar>>[] = [];
    for (let i = 0; i < 3; i += 1) s.push(await cenarioParaLembrar({ inicio: new Date(inicio.getTime() - i * MIN) }));
    const logs: unknown[] = [];
    const agora = antes(inicio, A);
    const r = await varrer(agora, {
      log: (evento, campos) => logs.push([evento, campos]),
      aposListar: async (id) => {
        if (id === s[1].reservaId) throw new Error(`falha com ${s[1].telefone}`);
      },
    });
    expect(r).toEqual({ examinadas: 3, registradas: 2, ignoradas: 0, falhas: 1 });
    expect(logs).toEqual([
      ['lembrete.registro_falhou', { salaoId: s[1].salaoId, reservaId: s[1].reservaId }],
      ['lembrete.varredura', { examinadas: 3, registradas: 2, ignoradas: 0, falhas: 1 }],
    ]);
    expect(await varrer(agora)).toMatchObject({ examinadas: 1, registradas: 1 });
    for (const x of s) expect(await revisoes(x.reservaId)).toEqual([[0, 'pendente']]);
  });

  it('fila fora do ar: o lembrete fica pendente (a reconciliação o recupera) e não conta como falha', async () => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio });
    const r = await varrer(antes(inicio, A), { enfileirar: async () => { throw new Error('fila fora'); } });
    expect(r).toMatchObject({ registradas: 1, falhas: 0 });
    expect(await revisoes(s.reservaId)).toEqual([[0, 'pendente']]);
  });

  it('CA-27: 501 candidatas: 500 na primeira execução, por início, e 1 na seguinte', async () => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio });
    await c.query(
      `WITH p AS (INSERT INTO profissional (salao_id, nome) SELECT $1, 'P' || g FROM generate_series(1, 500) g RETURNING id),
            r AS (INSERT INTO reserva (salao_id, cliente_id, inicio, fim, status, origem)
                  SELECT $1, $2, $3::timestamptz - g * interval '10 seconds', $3::timestamptz - g * interval '10 seconds' + interval '30 minutes', 'confirmado', 'equipe'
                    FROM generate_series(1, 500) g RETURNING id, inicio, fim),
            pn AS (SELECT id, row_number() OVER () AS n FROM p), rn AS (SELECT *, row_number() OVER () AS n FROM r)
       INSERT INTO reserva_item (salao_id, reserva_id, servico_id, profissional_id, ordem, inicio, fim, ocupado_ate, status,
                                 preco_centavos, duracao_min, atualizado_em)
       SELECT $1, rn.id, $4, pn.id, 0, rn.inicio, rn.fim, rn.fim, 'confirmado', 5000, 30, $3::timestamptz - interval '30 days'
         FROM rn JOIN pn USING (n)`,
      [s.salaoId, s.clienteId, inicio, s.servicoIds[0]],
    );
    const agora = antes(inicio, A);
    expect(await varrer(agora)).toEqual({ examinadas: 500, registradas: 500, ignoradas: 0, falhas: 0 });
    // a última por início é a do cenário
    expect(await lembretesDe(s.reservaId)).toEqual([]);
    expect(await varrer(agora)).toEqual({ examinadas: 1, registradas: 1, ignoradas: 0, falhas: 0 });
    expect(await revisoes(s.reservaId)).toEqual([[0, 'pendente']]);
    expect(await varrer(agora)).toMatchObject({ examinadas: 0 });
  }, 60_000);

  it('reserva inexistente na reavaliação → null (nada a registrar)', async () => {
    const s = await cenarioParaLembrar({ inicio: inicioNovo() });
    expect(await repos().mensagens.revisaoParaLembrete(ctxDo(s), randomUUID(), janelaDoLembrete(new Date(), A))).toBeNull();
  });

  it('o registro não altera a reserva nem os itens (RN-13)', async () => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio });
    const antesDe = await reservaDe(s.reservaId);
    await varrer(antes(inicio, A));
    expect(await reservaDe(s.reservaId)).toEqual(antesDe);
    const [m] = await lembretesDe(s.reservaId);
    expect((await obterPrisma().mensagem.findUniqueOrThrow({ where: { id: m.id } })).reservaItemId).toBeNull();
    expect((await lerMensagem(m.id)).estado).toBe('pendente');
    expect(DIA_MS).toBe(A);
  });
});
