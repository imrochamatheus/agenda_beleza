import { randomUUID } from 'node:crypto';

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LIMITE_LEMBRETES_WHATSAPP_MES } from '@/config/lembretes';
import { reenviarMensagemAdmin } from '@/server/admin/mensagens';
import { anonimizarCliente as anonimizarPeloServico } from '@/server/clientes/anonimizar';
import { ErroEnvioEmail } from '@/server/integrations/email/port';
import { consultarMensagensDaReserva } from '@/server/mensagens/consultar-por-reserva';
import { mesCivil } from '@/server/mensagens/limite-lembretes';
import type { CamposDeLog } from '@/server/mensagens/envio';
import { repos } from '@/server/repos';
import { obterPrisma } from '@/server/repos/db';
import { cancelarItem } from '@/server/reservas/cancelar';
import { cancelarTodos } from '@/server/reservas/cancelar-todos';
import { marcarStatusDoItem } from '@/server/reservas/marcar-status';
import { remarcarItem } from '@/server/reservas/remarcar';
import { criarTenantContext } from '@/server/tenant/context';

import { adminDeTeste } from '../../support/admin-saloes';
import { chamadasDaChave, criarCenarioMensagem, criarMensagem, criarOutraReserva, emailsPara, lerMensagem, lerTentativas, mensagensDaReservaDireto, mudarReserva } from '../../support/mensagens';
import type { CenarioMensagem } from '../../support/mensagens';
import { AGORA, criarCenario, criarComItens, DEPOIS, filaEspia, consentirConvite } from '../reservas/alteracao/apoio';

import { ctxDo, emailComFalhas, limparFalhasForcadas, registrar } from './apoio';
import { A, antes, cenarioParaLembrar, enviarEm, H, inicioNovo, lembretesDe, lembretesJaEnviados, simulado, varrer } from './apoio-lembretes';

// D-056, segunda parte: por onde cada mensagem sai (CB-3 a CB-6, CB-8, CB-9, CB-11, CB-15), contra o
// PostgreSQL real, com as portas simuladas e o relógio injetado.

const LIMITE = LIMITE_LEMBRETES_WHATSAPP_MES;
const db = () => obterPrisma();

beforeEach(async () => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await limparFalhasForcadas();
});
afterAll(() => {
  vi.restoreAllMocks();
});

const emailDaReserva = async (reservaId: string) =>
  (await db().reserva.findUniqueOrThrow({ where: { id: reservaId }, select: { cliente: { select: { email: true } } } })).cliente.email;

/** As quatro operações que avisam por e-mail, pelos serviços reais. Devolve a reserva e o resultado. */
const OPERACOES = [
  ['remarcacao', async (o: { email?: string | null }) => {
    const c = await criarCenario();
    const { id, itens: [x] } = await criarComItens(c, [{ hora: '10:00' }], o);
    const fila = filaEspia();
    return { c, id, fila, r: await remarcarItem(c.ctxEquipe, { reservaId: id, itemId: x, hora: '14:00' }, AGORA, { enfileirar: fila.enfileirar }) };
  }],
  ['cancelamento', async (o: { email?: string | null }) => {
    const c = await criarCenario();
    const { id, itens: [x] } = await criarComItens(c, [{ hora: '10:00' }, { servicoId: c.B, hora: '11:00' }], o);
    const fila = filaEspia();
    return { c, id, fila, r: await cancelarItem(c.ctxEquipe, { reservaId: id, itemId: x }, AGORA, { enfileirar: fila.enfileirar }) };
  }],
  ['cancelamento de todos', async (o: { email?: string | null }) => {
    const c = await criarCenario();
    const { id } = await criarComItens(c, [{ hora: '10:00' }], o);
    const fila = filaEspia();
    return { c, id, fila, r: await cancelarTodos(c.ctxEquipe, { reservaId: id }, AGORA, { enfileirar: fila.enfileirar }) };
  }],
  ['convite_avaliacao', async (o: { email?: string | null }) => {
    const c = await criarCenario();
    const { id, itens: [x] } = await criarComItens(c, [{ hora: '10:00' }], o);
    await consentirConvite(id);
    const fila = filaEspia();
    return { c, id, fila, r: await marcarStatusDoItem(c.ctxEquipe, { reservaId: id, itemId: x, destino: 'concluido' }, DEPOIS, { enfileirar: fila.enfileirar }) };
  }],
] as const;

describe('CB-3: remarcar, cancelar um item, cancelar todos e concluir avisam por e-mail', () => {
  it.each(OPERACOES)('%s: uma linha email, só com destinatario_email, enviada pela porta de e-mail', async (_nome, operar) => {
    const { id, fila, r } = await operar({});
    expect(r.resultado).toBe('atualizada');
    const email = await emailDaReserva(id);
    const [m, ...resto] = await mensagensDaReservaDireto(id);
    expect(resto).toEqual([]);
    expect(m).toMatchObject({ canal: 'email', estado: 'pendente', destinatarioEmail: email, destinatarioE164: null });
    expect(fila.total()).toBe(1);
    const whatsapp = vi.fn();
    await enviarEm(m.id, m.tipo === 'convite_avaliacao' ? DEPOIS : AGORA, 1, 5, A, { whatsapp, gerarLink: async () => 'https://app.exemplo.test/x' });
    const depois = await lerMensagem(m.id);
    expect(depois).toMatchObject({ estado: 'enviada', destinatarioEmail: email, destinatarioE164: null, parametros: null });
    const [e, ...outros] = await emailsPara(email);
    expect(outros).toEqual([]);
    expect(depois.provedorMensagemId).toBe(e.id);
    expect(whatsapp).not.toHaveBeenCalled();
  });
});

describe('CB-5: cliente sem e-mail', () => {
  it.each(OPERACOES)('%s: a operação conclui igual; a linha nasce nao_enviada/sem_email, sem job, com o motivo na tela', async (_nome, operar) => {
    const { c, id, fila, r } = await operar({ email: null });
    expect(r.resultado).toBe('atualizada');
    expect(await mensagensDaReservaDireto(id)).toEqual([
      expect.objectContaining({ canal: 'email', estado: 'nao_enviada', erroCodigo: 'sem_email', destinatarioEmail: null, destinatarioE164: null }),
    ]);
    expect(fila.total()).toBe(0);
    expect((await consultarMensagensDaReserva(c.ctxEquipe, id)).map((m) => m.motivo)).toEqual(['A cliente não tem e-mail cadastrado. Avise por telefone.']);
  });

  it('e-mail apagado entre o registro e o envio: mesmo fim no T1, sem tentativa; corrigido: vale o atual', async () => {
    const s = await criarCenarioMensagem({ revisao: 1 });
    const r = await registrar(s, 'remarcacao');
    await db().cliente.update({ where: { id: s.clienteId }, data: { email: null } });
    await enviarEm(r.mensagemId, new Date());
    expect(await lerMensagem(r.mensagemId)).toMatchObject({ estado: 'nao_enviada', erroCodigo: 'sem_email', destinatarioEmail: null });
    expect(await lerTentativas(r.mensagemId)).toEqual([]);

    const t = await criarCenarioMensagem({ revisao: 1 });
    const q = await registrar(t, 'remarcacao');
    const novo = `corrigido-${randomUUID()}@exemplo.test`;
    await db().cliente.update({ where: { id: t.clienteId }, data: { email: novo } });
    await enviarEm(q.mensagemId, new Date());
    expect(await lerMensagem(q.mensagemId)).toMatchObject({ estado: 'enviada', destinatarioEmail: novo });
    expect([await emailsPara(t.email), await emailsPara(novo)].map((l) => l.length)).toEqual([0, 1]);
  });
});

describe('CB-4 e CB-10: conteúdo do lembrete e contato do salão', () => {
  it('abaixo do limite: porta do WhatsApp com salao, data, itens e contato; a de e-mail não é chamada', async () => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio, servicos: ['Corte'] });
    await db().salao.update({ where: { id: s.salaoId }, data: { telefoneE164: '+557133334444', whatsappE164: '+5571999990000' } });
    await varrer(antes(inicio, A));
    const [m] = await lembretesDe(s.reservaId);
    expect(m).toMatchObject({ canal: 'whatsapp', destinatarioE164: s.telefone, destinatarioEmail: null });
    const email = vi.fn();
    await enviarEm(m.id, antes(inicio, A), 1, 5, A, { email });
    const [ch] = await chamadasDaChave(`${s.reservaId}:lembrete:0`);
    expect(Object.keys(ch.parametros).sort()).toEqual(['contato', 'data', 'itens', 'salao']);
    expect(ch.parametros.contato).toBe('(71) 99999-0000');
    expect(email).not.toHaveBeenCalled();
    expect(await emailsPara(s.email)).toEqual([]);
  });

  it.each([
    ['só o telefone', { telefoneE164: '+557133334444' }, () => '(71) 3333-4444'],
    ['sem número: a página do salão', {}, (slug: string) => `https://app.exemplo.test/${slug}`],
  ])('%s', async (_nome, data, esperado) => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio });
    const slug = `s-${randomUUID().slice(0, 12)}`;
    await db().salaoSlug.create({ data: { slug, salaoId: s.salaoId, atual: true } });
    await db().salao.update({ where: { id: s.salaoId }, data });
    const id = await criarMensagem({ salaoId: s.salaoId, reservaId: s.reservaId });
    await enviarEm(id, antes(inicio, A));
    expect((await chamadasDaChave(`${s.reservaId}:lembrete:0`))[0].parametros.contato).toBe(esperado(slug));
  });
});

describe('CB-6: limite mensal de lembretes por WhatsApp', () => {
  /** Lembrete registrado com o mês já com `jaEnviados`. */
  async function comMes(jaEnviados: number, o: { email?: null } = {}) {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio, ...o });
    const agora = antes(inicio, A);
    await lembretesJaEnviados(s, jaEnviados, agora);
    const fila = filaEspia();
    const r = await registrar(s, 'lembrete', agora);
    return { s, agora, fila, m: await lerMensagem(r.mensagemId), r };
  }

  it(`com ${LIMITE - 1} no mês, o seguinte sai por WhatsApp; com ${LIMITE}, por e-mail; sem e-mail, limite_mensal`, async () => {
    expect((await comMes(LIMITE - 1)).m).toMatchObject({ canal: 'whatsapp', estado: 'pendente' });

    const b = await comMes(LIMITE);
    expect(b.m).toMatchObject({ canal: 'email', estado: 'pendente', destinatarioEmail: b.s.email, destinatarioE164: null });
    await enviarEm(b.m.id, b.agora);
    const [e] = await emailsPara(b.s.email);
    expect(e.assunto).toMatch(/^Lembrete: seu horário no /);
    expect(await chamadasDaChave(b.r.chave)).toEqual([]);

    const c = await comMes(LIMITE, { email: null });
    expect(c.r).toMatchObject({ estado: 'nao_enviada', precisaEnfileirar: false });
    expect(c.m).toMatchObject({ canal: 'email', erroCodigo: 'limite_mensal', destinatarioEmail: null });
    expect((await consultarMensagensDaReserva(criarTenantContext({ usuarioId: randomUUID(), papel: 'gestor', salaoId: c.s.salaoId, profissionalId: null }), c.s.reservaId)).some((x) => x.motivo?.includes('limite'))).toBe(true);
  });

  it('só contam os lembretes por WhatsApp do salão e do mês que saíram, vão sair ou podem ter saído', async () => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio });
    const outro = await cenarioParaLembrar({ inicio });
    const agora = antes(inicio, A);
    const { de, ate } = mesCivil(agora, s.fuso);
    const contar = () => repos().mensagens.contarLembretesNoMes(ctxDo(s), { de, ate });
    await lembretesJaEnviados(outro, 3, agora);
    await lembretesJaEnviados(s, 1, new Date(de.getTime() - 1));
    await lembretesJaEnviados(s, 1, ate);
    await lembretesJaEnviados(s, 1, agora, { tipo: 'remarcacao' });
    await lembretesJaEnviados(s, 1, agora, { canal: 'email' });
    for (const estado of ['nao_enviada', 'substituida', 'cancelada_anonimizacao', 'falhou']) await lembretesJaEnviados(s, 1, agora, { estado });
    expect(await contar()).toBe(0);
    await lembretesJaEnviados(s, 1, de);
    await lembretesJaEnviados(s, 1, new Date(ate.getTime() - 1));
    for (const estado of ['pendente', 'enviando']) await lembretesJaEnviados(s, 1, agora, { estado });
    await lembretesJaEnviados(s, 1, agora, { estado: 'falhou', erroCodigo: 'resultado_incerto' });
    expect(await contar()).toBe(5);
  });
});

describe('CB-8: o canal da linha não muda depois do registro', () => {
  it('limite atingido depois do registro: retentativa e reenvio continuam por WhatsApp', async () => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio });
    const agora = antes(inicio, A);
    const r = await registrar(s, 'lembrete', agora);
    await lembretesJaEnviados(s, LIMITE, agora);
    await simulado.forcarFalhas(1, 'temporaria');
    expect(await enviarEm(r.mensagemId, agora)).toBe('reagendar');
    await simulado.forcarFalhas(1, 'permanente');
    await enviarEm(r.mensagemId, agora, 2);
    expect(await lerMensagem(r.mensagemId)).toMatchObject({ canal: 'whatsapp', estado: 'falhou' });
    const adm = await adminDeTeste();
    expect((await reenviarMensagemAdmin(adm.ctx, r.mensagemId, agora, { enfileirar: filaEspia().enfileirar })).resultado).toBe('reenfileirada');
    await enviarEm(r.mensagemId, agora);
    expect(await lerMensagem(r.mensagemId)).toMatchObject({ canal: 'whatsapp', estado: 'enviada' });
    expect(await emailsPara(s.email)).toEqual([]);
  });

  it('mês virado depois de um lembrete ir para o e-mail: o reenvio também sai por e-mail', async () => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio });
    const agora = antes(inicio, A);
    const id = await criarMensagem({ salaoId: s.salaoId, reservaId: s.reservaId, canal: 'email', estado: 'falhou', erroCodigo: 'email_conexao' });
    const adm = await adminDeTeste();
    await reenviarMensagemAdmin(adm.ctx, id, agora, { enfileirar: filaEspia().enfileirar });
    await enviarEm(id, agora);
    expect(await lerMensagem(id)).toMatchObject({ canal: 'email', estado: 'enviada', destinatarioEmail: s.email });
    expect(await chamadasDaChave(`${s.reservaId}:lembrete:0`)).toEqual([]);
  });
});

describe('CB-9: linhas por WhatsApp anteriores à mudança', () => {
  const ANTIGAS = [
    ['confirmacao', { revisao: 0 }],
    ['remarcacao', { revisao: 1 }],
    ['cancelamento', { revisao: 1, status: 'cancelado' }],
    ['convite_avaliacao', { revisao: 0, status: 'concluido', consentimentoConvite: true }],
  ] as const;

  it.each(ANTIGAS)('%s pendente, e depois reenviada: nao_enviada/canal_desativado, sem tentativa nem chamada', async (tipo, o) => {
    const s = await criarCenarioMensagem(o);
    const id = await criarMensagem({ salaoId: s.salaoId, reservaId: s.reservaId, tipo, canal: 'whatsapp', revisao: o.revisao, destinatarioE164: s.telefone });
    const portas = { whatsapp: vi.fn(), email: vi.fn(), gerarLink: vi.fn() };
    const conferir = async () => {
      expect(await enviarEm(id, new Date(), 1, 5, A, portas)).toBe('concluida');
      expect(await lerMensagem(id)).toMatchObject({ canal: 'whatsapp', estado: 'nao_enviada', erroCodigo: 'canal_desativado', destinatarioE164: null, destinatarioEmail: null });
      expect(await lerTentativas(id)).toEqual([]);
    };
    await conferir();
    await db().mensagem.update({ where: { id }, data: { estado: 'falhou', erroCodigo: 'timeout' } });
    const adm = await adminDeTeste();
    expect((await reenviarMensagemAdmin(adm.ctx, id, new Date(), { enfileirar: filaEspia().enfileirar })).resultado).toBe('reenfileirada');
    await conferir();
    for (const porta of Object.values(portas)) expect(porta).not.toHaveBeenCalled();
  });

  it('as finalizadas continuam legíveis para a equipe, com o rótulo do canal da época', async () => {
    const s = await criarCenarioMensagem({ revisao: 1 });
    for (const tipo of ['confirmacao', 'remarcacao'] as const) {
      await criarMensagem({ salaoId: s.salaoId, reservaId: s.reservaId, tipo, canal: 'whatsapp', revisao: tipo === 'confirmacao' ? 0 : 1, estado: 'enviada' });
    }
    const ctx = criarTenantContext({ usuarioId: randomUUID(), papel: 'gestor', salaoId: s.salaoId, profissionalId: null });
    expect((await consultarMensagensDaReserva(ctx, s.reservaId)).map((m) => m.rotulo).sort()).toEqual(['Confirmação enviada por WhatsApp', 'Remarcação 1 enviada por WhatsApp']);
  });
});

describe('CB-11 e CB-13: links, corpo e endereço nunca são gravados nem registrados', () => {
  const LINK = `https://app.exemplo.test/remarcar/${randomUUID()}`;
  const tudoGravado = async () =>
    (await db().$queryRaw<{ t: string }[]>`
      SELECT to_jsonb(x)::text AS t FROM mensagem x UNION ALL SELECT to_jsonb(x)::text FROM mensagem_tentativa x`).map((x) => x.t).join('\n');

  it.each([
    ['ausente', undefined, false],
    ['null', async () => null, false],
    ['com erro', async () => { throw new Error(LINK); }, false],
    ['com link', async () => LINK, true],
  ])('gerador de remarcação %s: o lembrete sai com o contato', async (_nome, gerarLinkRemarcacao, comLink) => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio });
    await db().salao.update({ where: { id: s.salaoId }, data: { whatsappE164: '+5571999990000' } });
    const id = await criarMensagem({ salaoId: s.salaoId, reservaId: s.reservaId });
    const logs: [string, CamposDeLog][] = [];
    await enviarEm(id, antes(inicio, A), 1, 5, A, { gerarLinkRemarcacao, log: (e, c) => logs.push([e, c]) });
    expect((await lerMensagem(id)).estado).toBe('enviada');
    const [ch] = await chamadasDaChave(`${s.reservaId}:lembrete:0`);
    expect(ch.parametros.contato).toBe(comLink ? `(71) 99999-0000 ou mude pelo link ${LINK}` : '(71) 99999-0000');
    expect(await tudoGravado()).not.toContain(LINK);
    expect(JSON.stringify(logs)).not.toContain(LINK);
  });

  it.each([
    ['conexao', true, 'reagendar', 'pendente'],
    // Credencial recusada é falha do operador: temporária, para uma senha vencida não perder os avisos (E-3).
    ['autenticacao', false, 'reagendar', 'pendente'],
    ['recusado', false, 'concluida', 'falhou'],
  ] as const)('e-mail com falha %s: %s, sem corpo nem endereço no log e na tentativa', async (codigo, temporario, resultado, estado) => {
    const s = await criarCenarioMensagem({ revisao: 1 });
    const r = await registrar(s, 'remarcacao');
    const email = emailComFalhas();
    email.falhar(1, () => new ErroEnvioEmail(codigo, temporario));
    const logs: [string, CamposDeLog][] = [];
    expect(await enviarEm(r.mensagemId, new Date(), 1, 5, A, { email: () => email.porta, log: (e, c) => logs.push([e, c]) })).toBe(resultado);
    expect(await lerMensagem(r.mensagemId)).toMatchObject({ estado, erroCodigo: `email_${codigo}` });
    const texto = JSON.stringify([logs, await lerTentativas(r.mensagemId)]);
    expect(logs[0][1]).toMatchObject({ canal: 'email', erroCodigo: `email_${codigo}` });
    for (const dado of [s.email!, s.telefone, s.salaoNome, s.clienteNome, '@']) expect(texto).not.toContain(dado);
  });
});

describe('CB-15: nenhuma linha terminal guarda o destinatário', () => {
  const limpa = async (id: string) => expect(await lerMensagem(id)).toMatchObject({ destinatarioE164: null, destinatarioEmail: null, parametros: null });
  const pendente = (s: CenarioMensagem, revisao = 1) => criarMensagem({ salaoId: s.salaoId, reservaId: s.reservaId, tipo: 'remarcacao', revisao, destinatarioEmail: s.email });

  it('anonimizar pelo serviço cancela as pendentes e limpa os dois destinatários, inclusive das enviadas', async () => {
    const s = await criarCenarioMensagem({ revisao: 1 });
    const pend = await pendente(s);
    const enviada = await criarMensagem({ salaoId: s.salaoId, reservaId: s.reservaId, tipo: 'cancelamento', revisao: 1, estado: 'enviada', destinatarioEmail: s.email });
    const zap = await criarMensagem({ salaoId: s.salaoId, reservaId: s.reservaId, estado: 'enviada', destinatarioE164: s.telefone });
    const ctx = criarTenantContext({ usuarioId: randomUUID(), papel: 'gestor', salaoId: s.salaoId, profissionalId: null });
    await anonimizarPeloServico(ctx, { clienteId: s.clienteId }, new Date());
    expect((await lerMensagem(pend)).estado).toBe('cancelada_anonimizacao');
    expect((await lerMensagem(enviada)).estado).toBe('enviada');
    for (const id of [pend, enviada, zap]) await limpa(id);
  });

  it('substituição, T1 terminal e recusa de reenvio também limpam', async () => {
    const s = await criarCenarioMensagem({ revisao: 1 });
    const substituida = await pendente(s);
    await mudarReserva(s.reservaId, { revisao: 2 });
    await repos().mensagens.substituirNaoVigentes(ctxDo(s), s.reservaId, new Date());
    expect((await lerMensagem(substituida)).estado).toBe('substituida');
    await limpa(substituida);

    const obsoleta = await criarMensagem({ salaoId: s.salaoId, reservaId: s.reservaId, tipo: 'cancelamento', revisao: 9, destinatarioEmail: s.email });
    await enviarEm(obsoleta, new Date());
    expect((await lerMensagem(obsoleta)).estado).toBe('substituida');
    await limpa(obsoleta);

    const falhou = await criarMensagem({ salaoId: s.salaoId, reservaId: s.reservaId, tipo: 'remarcacao', revisao: 2, estado: 'falhou', destinatarioEmail: s.email });
    await db().cliente.update({ where: { id: s.clienteId }, data: { nome: null, telefoneE164: null, email: null, anonimizadaEm: new Date() } });
    const adm = await adminDeTeste();
    await reenviarMensagemAdmin(adm.ctx, falhou, new Date(), { enfileirar: filaEspia().enfileirar });
    expect((await lerMensagem(falhou)).estado).toBe('cancelada_anonimizacao');
    await limpa(falhou);
  });
});

it('CB-14: 5 varreduras do mesmo lote com o limite atingido: uma linha email por reserva', async () => {
  const inicio = inicioNovo();
  const s = await cenarioParaLembrar({ inicio });
  // Em outra reserva: um lembrete de revisão maior tiraria a do cenário da varredura.
  await lembretesJaEnviados({ salaoId: s.salaoId, reservaId: await criarOutraReserva(s) }, LIMITE, antes(inicio, A + H));
  const rs = await Promise.all(Array.from({ length: 5 }, () => varrer(antes(inicio, A))));
  expect(rs.map((r) => r.falhas)).toEqual(Array(5).fill(0));
  expect((await lembretesDe(s.reservaId)).map((m) => [m.canal, m.estado])).toEqual([['email', 'pendente']]);
});
