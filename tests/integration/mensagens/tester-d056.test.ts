import { randomUUID } from 'node:crypto';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LIMITE_LEMBRETES_WHATSAPP_MES } from '@/config/lembretes';
import { normalizarEmailOpcional } from '@/lib/email';
import { anonimizarCliente } from '@/server/clientes/anonimizar';
import { validarMensagemEmail } from '@/server/integrations/email/port';
import type { MensagemEmail } from '@/server/integrations/email/port';
import type { EnvioModelo } from '@/server/integrations/whatsapp/port';
import { mesCivil } from '@/server/mensagens/limite-lembretes';
import { cancelarItem } from '@/server/reservas/cancelar';
import { cancelarTodos } from '@/server/reservas/cancelar-todos';
import { criarReserva } from '@/server/reservas/criar-reserva';
import { criarDecisorDeEncaixe } from '@/server/reservas/decisor-encaixe';
import { marcarStatusDoItem } from '@/server/reservas/marcar-status';
import { remarcarItem } from '@/server/reservas/remarcar';
import { obterPrisma } from '@/server/repos/db';
import { criarTenantContext } from '@/server/tenant/context';

import { capturarConsole, criarCenarioMensagem, criarOutraReserva, emailsPara, lerMensagem, mensagensDaReservaDireto } from '../../support/mensagens';
import { telefoneNovo } from '../../support/sql';
import { AGORA, criarCenario, criarComItens, filaEspia, sp } from '../reservas/alteracao/apoio';
import type { Cenario } from '../reservas/alteracao/apoio';

import { registrar } from './apoio';
import { A, antes, cenarioParaLembrar, enviarEm, H, inicioNovo, lembretesDe, lembretesJaEnviados, varrer } from './apoio-lembretes';

// Validação independente da D-056 (tester). As linhas do tempo comparam TODOS os envios de vários dias com uma
// lista esperada escrita à mão, em vez de conferir uma regra por vez.

const db = () => obterPrisma();
const MIN = 60_000;
const D = (dia: number, mes = 12) => ({ ano: 2026, mes, dia });
const semFila = () => ({ enfileirar: filaEspia().enfileirar });
const gestor = (salaoId: string) => criarTenantContext({ usuarioId: randomUUID(), papel: 'gestor', salaoId, profissionalId: null });

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

type Marcado = { id: string; itens: string[] };
async function marcar(c: Cenario, dia: ReturnType<typeof D>, horas: string[], quando = AGORA): Promise<Marcado> {
  const servicos = [c.A, c.B, c.C];
  const r = await criarReserva(
    c.ctxEquipe,
    {
      itens: horas.map((h, i) => ({ servicoId: servicos[i], profissionalId: c.ana, inicio: sp(dia, h) })),
      cliente: { nome: 'Cliente de Teste', telefone: telefoneNovo(), email: 'cliente@exemplo.test' },
      aceites: { mensagensReserva: true },
      modo: 'encaixe',
      agora: quando,
    },
    { decidirEncaixe: criarDecisorDeEncaixe(true), consentimentoOpcional: true },
  );
  if (r.resultado !== 'criada') throw new Error(`não criada: ${r.resultado}`);
  const ids = new Map(r.reserva.itens.map((i) => [i.servicoId.toLowerCase(), i.id]));
  return { id: r.reserva.id, itens: horas.map((_, i) => ids.get(servicos[i].toLowerCase())!) };
}

/** Relógio de 5 em 5 min: executa as ações na hora, varre e envia tudo o que estiver pendente. */
async function correr(
  de: Date,
  ate: Date,
  acoes: [Date, () => Promise<unknown>][],
  parado: (t: Date) => boolean = () => false,
) {
  const envios: { quando: number; e: EnvioModelo }[] = [];
  let agora = de;
  const whatsapp = () => ({
    enviarModelo: async (e: EnvioModelo) => {
      envios.push({ quando: agora.getTime(), e });
      return { provedorMensagemId: randomUUID() };
    },
  });
  const fila = [...acoes].sort((a, b) => a[0].getTime() - b[0].getTime());
  for (let t = de.getTime(); t <= ate.getTime(); t += 5 * MIN) {
    agora = new Date(t);
    while (fila.length > 0 && fila[0][0].getTime() <= t) await fila.shift()![1]();
    if (parado(agora)) continue;
    await varrer(agora);
    for (const m of await db().mensagem.findMany({ where: { tipo: 'lembrete', estado: 'pendente' } })) await enviarEm(m.id, agora, 1, 5, A, { whatsapp });
  }
  return envios;
}
const resumir = (envios: Awaited<ReturnType<typeof correr>>, nomes: Record<string, Marcado>) => {
  const nome = new Map(Object.entries(nomes).map(([n, r]) => [r.id, n]));
  return envios
    .map(({ quando, e }) => {
      const reserva = nome.get(e.chaveIdempotencia.split(':')[0]);
      const horas = [...e.parametros.itens.matchAll(/(\d\d:\d\d) /g)].map((x) => x[1]).join(',');
      return `${reserva} ${new Date(quando - 3 * H).toISOString().slice(5, 16)} ${e.parametros.data.slice(0, 5)} ${horas}`;
    })
    .sort();
};

describe('linha do tempo de dias, varredura a cada 5 min', () => {
  it('cada reserva recebe só os lembretes devidos, na hora devida e com o que vale naquele momento', async () => {
    const c = await criarCenario();
    const dia = D(1);
    const n = {
      normal: await marcar(c, dia, ['09:00']),
      umCanceladoDepois: await marcar(c, dia, ['10:00', '11:00']),
      primeiroCancelado: await marcar(c, dia, ['12:00', '17:00']),
      todosCancelados: await marcar(c, dia, ['13:00']),
      longeAntes: await marcar(c, dia, ['14:00']),
      longeDepois: await marcar(c, dia, ['15:00']),
      pertoAntes: await marcar(c, dia, ['16:00']),
      maisTardeDepois: await marcar(c, dia, ['08:00']),
      concluidoParcial: await marcar(c, dia, ['07:00', '22:00']),
    } as Record<string, Marcado>;
    const remarcar = (r: Marcado, i: number, data: string, hora: string, q: Date) => async () =>
      expect((await remarcarItem(c.ctxEquipe, { reservaId: r.id, itemId: r.itens[i], data, hora, confirmarEncaixe: true }, q, semFila())).resultado).toBe('atualizada');
    const cancelar = (r: Marcado, i: number, q: Date) => async () =>
      expect((await cancelarItem(c.ctxEquipe, { reservaId: r.id, itemId: r.itens[i] }, q, semFila())).resultado).toBe('atualizada');
    const em = (d: number, h: string, mes = 11) => sp(D(d, mes), h);
    const acoes: [Date, () => Promise<unknown>][] = [
      [em(30, '15:00'), cancelar(n.umCanceladoDepois, 1, em(30, '15:00'))],
      [em(29, '20:00'), cancelar(n.primeiroCancelado, 0, em(29, '20:00'))],
      [em(30, '08:00'), async () => expect((await cancelarTodos(c.ctxEquipe, { reservaId: n.todosCancelados.id }, em(30, '08:00'), semFila())).resultado).toBe('atualizada')],
      [em(29, '19:00'), remarcar(n.longeAntes, 0, '2026-12-10', '14:00', em(29, '19:00'))],
      [em(30, '16:00'), remarcar(n.longeDepois, 0, '2026-12-10', '15:00', em(30, '16:00'))],
      [em(30, '15:30'), remarcar(n.pertoAntes, 0, '2026-12-01', '18:00', em(30, '15:30'))],
      [em(30, '12:00'), remarcar(n.maisTardeDepois, 0, '2026-12-01', '19:00', em(30, '12:00'))],
      [em(30, '20:00'), async () => void (n.emCimaDaHora = await marcar(c, dia, ['20:00'], em(30, '20:00')))],
      [em(1, '07:10', 12), async () => expect((await marcarStatusDoItem(c.ctxEquipe, { reservaId: n.concluidoParcial.id, itemId: n.concluidoParcial.itens[0], destino: 'concluido' }, em(1, '07:10', 12), semFila())).resultado).toBe('atualizada')],
    ];
    const envios = await correr(em(29, '18:00'), em(1, '23:00', 12), acoes);
    envios.push(...(await correr(em(8, '00:00', 12), em(10, '16:00', 12), [])));
    expect(resumir(envios, n)).toEqual(
      [
        'normal 11-30T09:00 01/12 09:00',
        'umCanceladoDepois 11-30T10:00 01/12 10:00,11:00',
        'primeiroCancelado 11-30T17:00 01/12 17:00',
        'longeAntes 12-09T14:00 10/12 14:00',
        'longeDepois 11-30T15:00 01/12 15:00',
        'longeDepois 12-09T15:00 10/12 15:00',
        'maisTardeDepois 11-30T08:00 01/12 08:00',
        'maisTardeDepois 11-30T19:00 01/12 19:00',
        'concluidoParcial 11-30T07:00 01/12 07:00,22:00',
      ].sort(),
    );
  }, 120_000);

  it('worker parado das 21:00 às 02:00: só sai o que ainda está a menos de 3 h da hora prevista', async () => {
    const c = await criarCenario();
    const n = {
      jaEncerrou: await marcar(c, D(16), ['21:30']),
      aindaCabe: await marcar(c, D(16), ['23:30']),
      noLimite: await marcar(c, D(16), ['23:00']),
      depoisDaVolta: await marcar(c, D(17), ['06:00']),
    };
    const parado = (t: Date) => t >= sp(D(15), '21:00') && t < sp(D(16), '02:00');
    const envios = await correr(sp(D(15), '12:00'), sp(D(17), '07:00'), [], parado);
    expect(resumir(envios, n)).toEqual(['aindaCabe 12-16T02:00 16/12 23:30', 'depoisDaVolta 12-16T06:00 17/12 06:00']);
  }, 60_000);
});

describe('endereço aceito no cadastro sempre cabe na mensagem', () => {
  const rotulo63 = 'a'.repeat(63);
  const CANDIDATOS = [
    "o'brien@exemplo.com", 'a+b_c-d.e@sub.sub2.exemplo.com.br', '_@exemplo.com', '-@exemplo.com', '+@a.co', "''@a.co", '1@1.co',
    'MAIUSCULA@EXEMPLO.COM', '  aparado@exemplo.com  ', '\u00a0nbsp@exemplo.com\u00a0', '\ufeffbom@exemplo.com', '\nquebra@exemplo.com\r\n',
    'x@exemplo.photography', `x@exemplo.${'z'.repeat(63)}`, `${'l'.repeat(64)}@${rotulo63}.${rotulo63}.${'b'.repeat(57)}.com`,
    `${'l'.repeat(242)}@exemplo.com`, `${'l'.repeat(243)}@exemplo.com`, 'x@xn--caf-dma.com', 'x@exemplo.xn--p1ai', 'x@a-.com', 'x@a--b.com',
    '"com aspas"@exemplo.com', '"a@b"@exemplo.com', 'joão@exemplo.com', 'x@café.com', 'x@exemplo.рф', 'x@[127.0.0.1]', 'x@127.0.0.1', 'x@localhost',
    'a..b@exemplo.com', '.a@exemplo.com', 'a.@exemplo.com', 'a b@exemplo.com', 'a\u200bb@exemplo.com', 'a@b@exemplo.com', 'a@exemplo..com', '\u212Aelvin@exemplo.com',
    'İstanbul@exemplo.com', 'ﬁ@exemplo.com', 'a@exemplo.com\u2028x', 'a\u0000@exemplo.com', '%@a.co', 'a/b=c@a.co', 'a{b}@a.co', '😀@a.co',
  ];
  /** Sorteio determinístico sobre um alfabeto hostil. */
  function sorteados(n: number): string[] {
    const alfabeto = [..."abzZ019'\"+-_.@@.. \t\u00a0\u0085\u2028\u200bçéİK\\/<>,;:()[]%!#"];
    let s = 56;
    const prox = (m: number) => {
      s = (Math.imul(s, 1_664_525) + 1_013_904_223) >>> 0;
      return Math.floor((s / 2 ** 32) * m);
    };
    const parte = (max: number) => Array.from({ length: 1 + prox(max) }, () => alfabeto[prox(alfabeto.length)]).join('');
    return Array.from({ length: n }, (_, i) => (i % 2 ? `${parte(3)}@${parte(3)}.co` : `${parte(4)}@a${parte(2)}.${parte(2)}ab`));
  }

  it('casos estranhos e 200 mil sorteados: aceito pela regra única ⇒ aceito pela porta e pelos CHECKs do banco', async () => {
    const aceitos = [...new Set([...CANDIDATOS, ...sorteados(200_000)].map((e) => normalizarEmailOpcional(e)).filter((e): e is string => typeof e === 'string'))];
    expect(aceitos.length).toBeGreaterThan(500);
    for (const para of aceitos) expect(() => validarMensagemEmail({ para, assunto: 'a', texto: 'b' }), para).not.toThrow();
    // As expressões vêm do catálogo: uma migração que mude o CHECK é testada aqui sem cópia.
    const checks = await db().$queryRaw<{ nome: string; expr: string }[]>`
      SELECT conname::text AS nome, pg_get_expr(conbin, conrelid) AS expr FROM pg_constraint
       WHERE conname IN ('mensagem_destinatario_email_chk', 'cliente_email_minusculo_chk', 'cliente_email_tamanho_chk')`;
    expect(checks).toHaveLength(3);
    for (const { nome, expr } of checks) {
      const coluna = nome.startsWith('mensagem') ? 'destinatario_email' : 'email';
      const recusados = await db().$queryRawUnsafe<{ e: string }[]>(`SELECT ${coluna} AS e FROM unnest($1::text[]) AS x(${coluna}) WHERE NOT (${expr})`, aceitos);
      expect(recusados, nome).toEqual([]);
    }
  });

  it('de ponta a ponta: remarcar grava e envia ao endereço, sem 23514', async () => {
    const validos = CANDIDATOS.map((e) => normalizarEmailOpcional(e)).filter((e): e is string => typeof e === 'string');
    expect(validos.length).toBeGreaterThan(15);
    for (const email of validos) {
      const s = await criarCenarioMensagem({ revisao: 1, email });
      const r = await registrar(s, 'remarcacao');
      await enviarEm(r.mensagemId, new Date());
      expect(await lerMensagem(r.mensagemId), email).toMatchObject({ estado: 'enviada', destinatarioEmail: email });
    }
  });
});

describe('limite mensal pela varredura', () => {
  const LIMITE = LIMITE_LEMBRETES_WHATSAPP_MES;
  /** Reservas extras do mesmo salão no mesmo horário, com outro profissional cada. */
  async function reservasDoSalao(s: Awaited<ReturnType<typeof cenarioParaLembrar>>, n: number) {
    const ids = [s.reservaId];
    for (let i = 1; i < n; i++) {
      const p = await db().profissional.create({ data: { salaoId: s.salaoId, nome: `P${i}` }, select: { id: true } });
      const id = await criarOutraReserva({ ...s, profissionalId: p.id }, { diasAdiante: 400 + i });
      const itens = await db().reservaItem.findMany({ where: { reservaId: id }, orderBy: { ordem: 'asc' } });
      for (const it of itens) {
        const inicio = new Date(s.inicio.getTime() + it.ordem * 30 * MIN);
        const fim = new Date(inicio.getTime() + 30 * MIN);
        await db().reservaItem.update({ where: { id: it.id }, data: { inicio, fim, ocupadoAte: fim, atualizadoEm: antes(s.inicio, 30 * A) } });
      }
      await db().reserva.update({ where: { id }, data: { inicio: s.inicio, fim: new Date(s.inicio.getTime() + itens.length * 30 * MIN) } });
      ids.push(id);
    }
    return ids;
  }
  const canais = async (ids: string[]) => (await Promise.all(ids.map(lembretesDe))).flat().map((m) => m.canal).sort();

  it('a trava corta no meio do lote e só o salão cheio é desviado', async () => {
    const inicio = inicioNovo();
    const cheio = await cenarioParaLembrar({ inicio });
    const livre = await cenarioParaLembrar({ inicio });
    const ids = await reservasDoSalao(cheio, 4);
    const fora = { salaoId: cheio.salaoId, reservaId: await criarOutraReserva(cheio, { diasAdiante: 700 }) };
    await lembretesJaEnviados(fora, LIMITE - 2, antes(inicio, A));
    await varrer(antes(inicio, A));
    expect(await canais(ids)).toEqual(['email', 'email', 'whatsapp', 'whatsapp']);
    expect(await canais([livre.reservaId])).toEqual(['whatsapp']);
  });

  it('5 varreduras simultâneas perto do limite: uma linha por reserva e nenhum envio perdido', async () => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio });
    const ids = await reservasDoSalao(s, 5);
    await lembretesJaEnviados({ salaoId: s.salaoId, reservaId: await criarOutraReserva(s, { diasAdiante: 700 }) }, LIMITE - 1, antes(inicio, A));
    const rs = await Promise.all(Array.from({ length: 5 }, () => varrer(antes(inicio, A))));
    expect(rs.reduce((n, r) => n + r.falhas, 0)).toBe(0);
    const c = await canais(ids);
    expect(c).toHaveLength(5);
    expect(c.filter((x) => x === 'whatsapp').length).toBeGreaterThanOrEqual(1);
  });

  it.each(['America/Sao_Paulo', 'America/Manaus', 'America/Noronha'])('virada do ano em %s: 1 ms antes da meia-noite local vai por e-mail; à meia-noite, WhatsApp', async (fuso) => {
    const horas = { 'America/Sao_Paulo': 3, 'America/Manaus': 4, 'America/Noronha': 2 }[fuso]!;
    // Um ano só deste caso, para não cruzar com os outros da varredura global.
    const virada = new Date(Date.UTC(2041 + horas, 0, 1, horas));
    expect(mesCivil(virada, fuso).de).toEqual(virada);
    for (const [agora, canal] of [[antes(virada, 1), 'email'], [virada, 'whatsapp']] as const) {
      const s = await cenarioParaLembrar({ inicio: new Date(agora.getTime() + A), fuso });
      await lembretesJaEnviados({ salaoId: s.salaoId, reservaId: await criarOutraReserva(s) }, LIMITE, antes(virada, 5 * MIN));
      await varrer(agora);
      expect(await canais([s.reservaId]), canal).toEqual([canal]);
    }
  });

  it('lembrete por e-mail nunca leva o link de remarcação', async () => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio });
    await lembretesJaEnviados({ salaoId: s.salaoId, reservaId: await criarOutraReserva(s) }, LIMITE, antes(inicio, A));
    await varrer(antes(inicio, A));
    const [m] = await lembretesDe(s.reservaId);
    const gerarLinkRemarcacao = vi.fn(async () => 'https://app.exemplo.test/remarcar/segredo');
    await enviarEm(m.id, antes(inicio, A), 1, 5, A, { gerarLinkRemarcacao });
    const [e] = await emailsPara(s.email);
    expect(e.assunto).toContain('Lembrete');
    expect(e.corpo).not.toContain('segredo');
    expect(gerarLinkRemarcacao).not.toHaveBeenCalled();
  });
});

describe('isolamento entre salões', () => {
  it('mesma pessoa em dois salões: consentimento, e-mail e contato são os de cada um', async () => {
    const telefone = telefoneNovo();
    const inicio = inicioNovo();
    const a = await cenarioParaLembrar({ inicio, telefone });
    const b = await cenarioParaLembrar({ inicio, telefone, versaoTermos: '2026-12-29-provisorio' });
    await db().salao.update({ where: { id: a.salaoId }, data: { whatsappE164: '+5571911110000' } });
    await db().salao.update({ where: { id: b.salaoId }, data: { whatsappE164: '+5571922220000' } });
    await varrer(antes(inicio, A));
    expect((await lembretesDe(a.reservaId)).map((m) => [m.salaoId, m.estado])).toEqual([[a.salaoId, 'pendente']]);
    expect((await lembretesDe(b.reservaId)).map((m) => [m.salaoId, m.estado, m.erroCodigo])).toEqual([[b.salaoId, 'nao_enviada', 'sem_consentimento_lembrete']]);

    await db().reservaItem.updateMany({ where: { reservaId: { in: [a.reservaId, b.reservaId] } }, data: { revisao: 1 } });
    await db().reserva.updateMany({ where: { id: { in: [a.reservaId, b.reservaId] } }, data: { revisao: 1 } });
    for (const s of [a, b]) await enviarEm((await registrar(s, 'remarcacao')).mensagemId, new Date());
    const textoA = (await emailsPara(a.email)).map((e) => e.corpo).join();
    const textoB = (await emailsPara(b.email)).map((e) => e.corpo).join();
    expect(textoA).toContain('(71) 91111-0000');
    expect(textoA).toContain(a.salaoNome);
    expect(textoA).not.toContain(b.salaoNome);
    expect(textoB).toContain('(71) 92222-0000');
    expect(textoB).not.toContain(a.salaoNome);

    await anonimizarCliente(gestor(a.salaoId), { clienteId: a.clienteId }, new Date());
    expect((await mensagensDaReservaDireto(b.reservaId)).find((m) => m.tipo === 'remarcacao')?.destinatarioEmail).toBe(b.email);
  });
});

describe('dados pessoais', () => {
  it('depois da anonimização, nenhuma tabela do domínio guarda e-mail nem telefone', async () => {
    const c = await criarCenario();
    const email = `rastro-${randomUUID()}@exemplo.test`;
    const { id, itens } = await criarComItens(c, [{ hora: '10:00' }, { servicoId: c.B, hora: '11:00' }], { email });
    const { clienteId, cliente } = await db().reserva.findUniqueOrThrow({ where: { id }, include: { cliente: true } });
    await remarcarItem(c.ctxEquipe, { reservaId: id, itemId: itens[0], hora: '14:00' }, AGORA, semFila());
    const [remarcacao] = await mensagensDaReservaDireto(id);
    await enviarEm(remarcacao.id, AGORA);
    await registrar({ salaoId: c.s.salaoId, reservaId: id } as Parameters<typeof registrar>[0], 'lembrete', AGORA, { revisao: 1 });
    await cancelarItem(c.ctxEquipe, { reservaId: id, itemId: itens[1] }, AGORA, semFila());
    const antesDe = await mensagensDaReservaDireto(id);
    expect(antesDe.filter((m) => m.destinatarioEmail === email).length).toBeGreaterThanOrEqual(2);
    await anonimizarCliente(gestor(c.s.salaoId), { clienteId }, AGORA);
    const tabelas = await db().$queryRaw<{ t: string }[]>`
      SELECT table_name::text AS t FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name NOT LIKE 'sim\\_%' AND table_name <> 'email_log'`;
    for (const { t } of tabelas) {
      const [{ n }] = await db().$queryRawUnsafe<{ n: number }[]>(
        `SELECT count(*)::int AS n FROM "${t}" x WHERE to_jsonb(x)::text LIKE '%' || $1 || '%' OR to_jsonb(x)::text LIKE '%' || $2 || '%'`, email, cliente.telefoneE164);
      expect(n, t).toBe(0);
    }
  });

  it('erro da porta com endereço, corpo, link e telefone na mensagem: nada chega a log, tentativa ou retorno', async () => {
    const con = capturarConsole();
    const link = `https://app.exemplo.test/s/avaliar/${randomUUID()}`;
    const s = await criarCenarioMensagem({ status: 'concluido', consentimentoConvite: true });
    const r = await registrar(s, 'convite_avaliacao');
    const linhas: string[] = [];
    const enviar = async (m: MensagemEmail) => {
      expect(m.texto).toContain(link);
      throw Object.assign(new Error(`550 ${m.para} ${m.texto} ${s.telefone}`), { response: m.para });
    };
    const saida = await enviarEm(r.mensagemId, new Date(), 1, 5, A, { email: () => ({ enviar }), gerarLink: async () => link, log: (e, c) => linhas.push(e + JSON.stringify(c)) });
    expect(saida).toBe('reagendar');
    const tentativas = await db().mensagemTentativa.findMany({ where: { mensagemId: r.mensagemId } });
    const m = await lerMensagem(r.mensagemId);
    const tudo = [...linhas, ...con.linhas, JSON.stringify(tentativas), JSON.stringify({ ...m, destinatarioEmail: null })].join('\n');
    for (const dado of [s.email!, link, s.telefone, s.clienteNome]) expect(tudo).not.toContain(dado);
    con.restaurar();
  });
});
