import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { reenviarMensagemAdmin } from '@/server/admin/mensagens';
import { rotuloDaMensagem } from '@/server/mensagens/rotulos';
import { obterPrisma } from '@/server/repos/db';

import { adminDeTeste } from '../../support/admin-saloes';
import { anonimizarCliente, chamadasDaChave, criarMensagem, lerMensagem, lerTentativas, mudarReserva } from '../../support/mensagens';

import { criarPipeline, esperarJob, esperarMensagem, itensDa, limparFalhasForcadas } from './apoio';
import type { Pipeline } from './apoio';
import { A, antes, cenarioParaLembrar, enviarEm, H, inicioNovo, lembretesDe, simulado, varrer } from './apoio-lembretes';

// D-056: envio do lembrete (T1, porta simulada, T2) contra o PostgreSQL real: conteúdo, prazo, vigência,
// retentativa, reenvio e anonimização. A última parte usa o worker pg-boss real.

beforeEach(limparFalhasForcadas);
afterAll(limparFalhasForcadas);

/** Cenário já lembrado (mensagem `pendente`) 24 h antes do início. */
async function lembrada(o: Partial<Parameters<typeof cenarioParaLembrar>[0]> = {}) {
  const inicio = o.inicio ?? inicioNovo();
  const s = await cenarioParaLembrar({ ...o, inicio });
  await varrer(antes(inicio, A));
  const [m] = await lembretesDe(s.reservaId);
  return { s, inicio, id: m.id, chave: `${s.reservaId}:lembrete:${m.revisao}` };
}

describe('conteúdo (CA-12, CA-24)', () => {
  it('CA-12: item cancelado depois do registro não aparece; sai uma vez, com os dois restantes', async () => {
    const { s, inicio, id, chave } = await lembrada({ servicos: ['Corte', 'Escova', 'Barba'] });
    const [, escova] = await itensDa(s.reservaId);
    const db = obterPrisma();
    await db.reserva.update({ where: { id: s.reservaId }, data: { revisao: 1 } });
    await db.reservaItem.update({ where: { id: escova.id }, data: { status: 'cancelado', revisao: 1 } });
    expect(await enviarEm(id, antes(inicio, A - 1000))).toBe('concluida');
    expect((await lerMensagem(id)).estado).toBe('enviada');
    const [ch, ...resto] = await chamadasDaChave(chave);
    expect(resto).toEqual([]);
    expect(ch).toMatchObject({ modelo: 'lembrete', destinatario: s.telefone, resultado: 'sucesso' });
    expect(ch.parametros.itens).toBe(`10:00 Corte com ${s.profissionalNome}; 11:00 Barba com ${s.profissionalNome}`);
    expect(await varrer(antes(inicio, 23 * H))).toMatchObject({ examinadas: 0 });
  });

  it.each([
    ['America/Sao_Paulo', '2030-06-10', '10/06/2030', '00:30'],
    ['America/Manaus', '2030-06-17', '16/06/2030', '23:30'],
    ['America/Noronha', '2030-06-24', '24/06/2030', '01:30'],
  ])('CA-24: %s mostra data e hora locais perto da meia-noite', async (fuso, dia, data, hora) => {
    const { s, inicio, id, chave } = await lembrada({ inicio: new Date(`${dia}T03:30:00Z`), fuso, servicos: ['Corte'] });
    await enviarEm(id, antes(inicio, A));
    const [ch] = await chamadasDaChave(chave);
    expect(ch.parametros).toEqual({ salao: s.salaoNome, data, itens: `${hora} Corte com ${s.profissionalNome}`, contato: 'https://app.exemplo.test' });
  });
});

describe('prazo no envio (CA-15, CA-16, CA-17)', () => {
  const foraDoPrazo = { estado: 'nao_enviada', erroCodigo: 'fora_do_prazo', destinatarioE164: null };

  it('CA-15: no início do atendimento termina nao_enviada, sem tentativa nem chamada, com motivo em pt-BR', async () => {
    const { inicio, id, chave } = await lembrada();
    expect(await enviarEm(id, inicio)).toBe('concluida');
    const m = await lerMensagem(id);
    expect(m).toMatchObject(foraDoPrazo);
    expect(await lerTentativas(id)).toEqual([]);
    expect(await chamadasDaChave(chave)).toEqual([]);
    expect(rotuloDaMensagem(m)).toEqual({ rotulo: 'Lembrete não enviado', motivo: 'O prazo do lembrete já tinha passado.' });
  });

  it('CA-16: 21 h + 1 ms antes ainda sai; 21 h exatas não (nada de madrugada depois de uma parada)', async () => {
    const a = await lembrada();
    await enviarEm(a.id, antes(a.inicio, 21 * H + 1));
    expect((await lerMensagem(a.id)).estado).toBe('enviada');
    const b = await lembrada();
    await enviarEm(b.id, antes(b.inicio, 21 * H));
    expect(await lerMensagem(b.id)).toMatchObject(foraDoPrazo);
    // atendimento às 08:00, worker de volta às 02:00 do mesmo dia
    const c = await lembrada();
    await enviarEm(c.id, antes(c.inicio, 6 * H));
    expect(await lerMensagem(c.id)).toMatchObject(foraDoPrazo);
    expect(await chamadasDaChave(c.chave)).toEqual([]);
  });

  it('CA-17: primeiro item concluído e outro à tarde: às 11:00 não sai', async () => {
    const { s, inicio, id } = await lembrada();
    const [primeiro, segundo] = await itensDa(s.reservaId);
    const db = obterPrisma();
    const tarde = new Date(inicio.getTime() + 6 * H);
    await db.reservaItem.update({ where: { id: segundo.id }, data: { inicio: tarde, fim: new Date(tarde.getTime() + H / 2), ocupadoAte: new Date(tarde.getTime() + H / 2) } });
    await db.reservaItem.update({ where: { id: primeiro.id }, data: { status: 'concluido' } });
    await db.reserva.update({ where: { id: s.reservaId }, data: { fim: new Date(tarde.getTime() + H / 2) } });
    await enviarEm(id, new Date(inicio.getTime() + 2 * H));
    expect(await lerMensagem(id)).toMatchObject(foraDoPrazo);
  });

  it('CA-15: retentativa e reenvio do super admin fora do prazo terminam fora_do_prazo', async () => {
    const r = await lembrada();
    await simulado.forcarFalhas(1, 'temporaria');
    expect(await enviarEm(r.id, antes(r.inicio, 21 * H + 60_000))).toBe('reagendar');
    expect((await lerMensagem(r.id)).estado).toBe('pendente');
    expect(await enviarEm(r.id, antes(r.inicio, 21 * H), 2)).toBe('concluida');
    expect(await lerMensagem(r.id)).toMatchObject(foraDoPrazo);
    expect(await lerTentativas(r.id)).toHaveLength(1);

    const adm = await adminDeTeste();
    const f = await lembrada();
    await obterPrisma().mensagem.update({ where: { id: f.id }, data: { estado: 'falhou', erroCodigo: 'timeout' } });
    const agora = antes(f.inicio, H);
    const res = await reenviarMensagemAdmin(adm.ctx, f.id, agora, { enfileirar: async () => ({ criado: true, id: 'job' }) });
    expect(res.resultado).toBe('reenfileirada');
    await enviarEm(f.id, agora);
    expect(await lerMensagem(f.id)).toMatchObject(foraDoPrazo);
    expect(await chamadasDaChave(f.chave)).toEqual([]);
  });
});

describe('vigência, consentimento e anonimização no envio (CA-10, CA-14, CA-21, CA-22)', () => {
  it('CA-10: enviando, a tentativa falha e a reserva é remarcada: a retentativa termina obsoleta sem chamar a porta', async () => {
    const { s, inicio, id, chave } = await lembrada();
    await simulado.forcarFalhas(1, 'temporaria');
    expect(await enviarEm(id, antes(inicio, A))).toBe('reagendar');
    await mudarReserva(s.reservaId, { revisao: 1 });
    expect(await enviarEm(id, antes(inicio, A - 1000), 2)).toBe('concluida');
    expect(await lerMensagem(id)).toMatchObject({ estado: 'substituida', erroCodigo: 'obsoleta' });
    expect(await chamadasDaChave(chave)).toHaveLength(1);
  });

  it('CA-14: cancelada entre o registro e o envio: substituida, porta não chamada', async () => {
    const { s, inicio, id, chave } = await lembrada();
    await mudarReserva(s.reservaId, { status: 'cancelado', revisao: 1 });
    await enviarEm(id, antes(inicio, A));
    expect((await lerMensagem(id)).estado).toBe('substituida');
    expect(await chamadasDaChave(chave)).toEqual([]);
  });

  it.each([
    ['2026-12-31-provisorio', 'enviada'],
    ['2027-03-01', 'enviada'],
    ['2026-12-29-provisorio', 'nao_enviada'],
    ['versao-de-teste', 'nao_enviada'],
    ['v1', 'nao_enviada'],
  ])('CA-21: no envio, aceite %s → %s', async (versaoTermos, estado) => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio, versaoTermos });
    const id = await criarMensagem({ salaoId: s.salaoId, reservaId: s.reservaId, tipo: 'lembrete' });
    await enviarEm(id, antes(inicio, A));
    expect(await lerMensagem(id)).toMatchObject({ estado, erroCodigo: estado === 'enviada' ? null : 'sem_consentimento_lembrete' });
  });

  it('CA-22: anonimizada entre o registro e o envio: cancelada_anonimizacao, sem telefone, porta não chamada', async () => {
    const { s, inicio, id, chave } = await lembrada();
    await anonimizarCliente(s.clienteId);
    await enviarEm(id, antes(inicio, A));
    expect(await lerMensagem(id)).toMatchObject({ estado: 'cancelada_anonimizacao', destinatarioE164: null });
    expect(await chamadasDaChave(chave)).toEqual([]);
  });
});

describe('CA-18: worker pg-boss real, do cron ao envio', () => {
  // O relógio do worker é injetado: 24 h antes de INICIO.
  const INICIO = new Date('2035-05-10T13:00:00Z');
  let p: Pipeline;
  beforeAll(async () => {
    p = await criarPipeline({ lembretes: true, agora: () => antes(INICIO, A), env: { QUEUE_RETRY_LIMIT: '2' } });
  }, 60_000);
  afterAll(async () => {
    await p?.encerrar();
  });
  const rodarVarredura = async () => {
    const r = await p.enfileirar('lembretes', {});
    if (r.criado) await esperarJob(p, 'lembretes', r.id);
  };

  it('duas falhas temporárias e sucesso: a mesma linha, 3 tentativas, um envio aceito', async () => {
    const s = await cenarioParaLembrar({ inicio: INICIO });
    await p.simulado.forcarFalhas(2, 'temporaria');
    await rodarVarredura();
    const [m] = await lembretesDe(s.reservaId);
    await esperarMensagem(m.id, 'enviada', 30_000);
    const ch = await chamadasDaChave(`${s.reservaId}:lembrete:0`);
    expect(ch.map((x) => x.resultado).sort()).toEqual(['falha', 'falha', 'sucesso']);
    expect(await lembretesDe(s.reservaId)).toHaveLength(1);
    const logs = p.logs().join('\n');
    expect(logs).toContain('lembrete.varredura');
    for (const pessoal of [s.telefone, s.clienteNome, s.profissionalNome]) expect(logs).not.toContain(pessoal);
  }, 40_000);

  it('tentativas esgotadas: falhou, e as varreduras seguintes não criam outra linha', async () => {
    const s = await cenarioParaLembrar({ inicio: INICIO });
    await p.simulado.forcarFalhas(3, 'temporaria');
    await rodarVarredura();
    const [m] = await lembretesDe(s.reservaId);
    await esperarMensagem(m.id, 'falhou', 30_000);
    await rodarVarredura();
    expect((await lembretesDe(s.reservaId)).map((x) => [x.id, x.estado])).toEqual([[m.id, 'falhou']]);
  }, 40_000);
});
