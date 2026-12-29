import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { ErroEnvioEmail } from '@/server/integrations/email/port';
import { enfileirarMensagens } from '@/server/mensagens/enfileirar';
import { obterPrisma } from '@/server/repos/db';

import {
  anonimizarCliente,
  chamadasDaChave,
  checksumDeTabelas,
  criarCenarioMensagem,
  criarMensagem,
  emailsPara,
  lerMensagem,
  lerTentativas,
  mudarReserva,
  TABELAS_INTOCAVEIS,
} from '../../support/mensagens';
import type { CenarioMensagem } from '../../support/mensagens';

import {
  APP_URL_DE_TESTE,
  criarPipeline,
  emailComFalhas,
  esperarJob,
  esperarMensagem,
  limparFalhasForcadas,
  registrar,
  registrarEEnfileirar,
  registrarESubstituir,
} from './apoio';
import type { Pipeline } from './apoio';

// D-024 T-7: o envio ponta a ponta com o worker pg-boss real, o WhatsApp e o e-mail simulados.
// D-056: o lembrete é o único por WhatsApp; os casos de falha e retentativa valem nos dois canais.
// CA-1, CA-2, CA-3, CA-5, CA-7, CA-13, CA-14, CA-15, CA-17, CA-20, CA-21, CA-27.

let p: Pipeline;
/** Tudo que identifica pessoas nos cenários, para a prova de log limpo (CA-21). */
const pessoais: string[] = [];
const guardar = (s: CenarioMensagem) => pessoais.push(s.telefone, s.email!, s.clienteNome, s.salaoNome, s.profissionalNome, ...s.servicoNomes);

const email = emailComFalhas();
const temporariaDeEmail = () => new ErroEnvioEmail('conexao', true);
/** As falhas forçadas, a contagem de chamadas e o código de erro de cada canal. */
const CANAIS = [
  { tipo: 'lembrete', canal: 'whatsapp', revisao: 0, codigo: { temporaria: 'falha_forcada', permanente: 'falha_forcada' } },
  { tipo: 'remarcacao', canal: 'email', revisao: 1, codigo: { temporaria: 'email_conexao', permanente: 'email_recusado' } },
] as const;
type Canal = (typeof CANAIS)[number];
const forcar = async (c: Canal, n: number, tipo: 'temporaria' | 'permanente') => {
  if (c.canal === 'whatsapp') await p.simulado.forcarFalhas(n, tipo);
  else email.falhar(n, tipo === 'temporaria' ? temporariaDeEmail : () => new ErroEnvioEmail('recusado', false));
};
const chamadasDoCanal = async (c: Canal, s: CenarioMensagem, chave: string) =>
  c.canal === 'whatsapp' ? (await chamadasDaChave(chave)).length : email.chamadas(s.email);

beforeAll(async () => {
  p = await criarPipeline({ email: email.porta, gerarLink: async () => `${APP_URL_DE_TESTE}/avaliar/x` });
}, 60_000);
afterAll(async () => {
  await p?.encerrar();
});
const limpar = async () => {
  email.limpar();
  await limparFalhasForcadas();
};
beforeEach(limpar);
afterEach(limpar);

describe('CA-1: lembrete enviado com os parâmetros no fuso do salão', () => {
  it('1 mensagem enviada, 1 tentativa sucesso, 1 chamada com a chave e os parâmetros certos (23:30 local)', async () => {
    // 2031-11-22T02:30Z = 21/11/2031 23:30 em São Paulo (o dia UTC é outro).
    const s = await criarCenarioMensagem({ inicio: new Date('2031-11-22T02:30:00Z'), servicos: ['Corte', 'Barba', 'Hidratação'] });
    guardar(s);
    const r = await registrarEEnfileirar(p, s, 'lembrete');
    const m = await esperarMensagem(r.mensagemId, 'enviada');
    expect(m.provedorMensagemId).toMatch(/^wamid\.SIM\./);
    expect(m.enviadaEm).toBeInstanceOf(Date);
    expect(m.erroCodigo).toBeNull();
    expect(m.destinatarioE164).toBe(s.telefone);
    expect(m.parametros).toBeNull();
    const t = await lerTentativas(r.mensagemId);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ numero: 1, resultado: 'sucesso', erroCodigo: null });
    const chamadas = await chamadasDaChave(`${s.reservaId}:lembrete:0`);
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]).toMatchObject({ destinatario: s.telefone, modelo: 'lembrete', resultado: 'sucesso' });
    // Itens por início, numa linha; o salão sem telefone nem slug usa o APP_URL como contato (D-056 E-4).
    const n = s.profissionalNome;
    expect(chamadas[0].parametros).toEqual({
      salao: s.salaoNome,
      data: '21/11/2031',
      itens: `23:30 Corte com ${n}; 00:00 Barba com ${n}; 00:30 Hidratação com ${n}`,
      contato: APP_URL_DE_TESTE,
    });
  });

  it('usa o fuso do salão no momento do envio (fuso diferente → dia e hora diferentes)', async () => {
    const s = await criarCenarioMensagem({ inicio: new Date('2031-11-22T02:30:00Z'), fuso: 'America/Manaus' });
    guardar(s);
    const r = await registrarEEnfileirar(p, s, 'lembrete');
    await esperarMensagem(r.mensagemId, 'enviada');
    const [c] = await chamadasDaChave(r.chave);
    expect(c.parametros).toMatchObject({ data: '21/11/2031', itens: expect.stringMatching(/^22:30 Corte com /) });
  });

  it('cancelamento sai por e-mail com o texto montado no fuso do salão, sem nome nem telefone da cliente', async () => {
    const s = await criarCenarioMensagem({ status: 'cancelado', revisao: 1 });
    guardar(s);
    const r = await registrarEEnfileirar(p, s, 'cancelamento');
    await esperarMensagem(r.mensagemId, 'enviada');
    expect(await chamadasDaChave(r.chave)).toEqual([]);
    const [e, ...resto] = await emailsPara(s.email);
    expect(resto).toEqual([]);
    expect(e.assunto).toMatch(/^Horário cancelado no .+ em \d{2}\/\d{2}\/\d{4}$/);
    expect(e.corpo).toContain(`10:00 Corte com ${s.profissionalNome}\n10:30 Escova com ${s.profissionalNome}`);
    for (const dado of [s.clienteNome, s.telefone]) expect(e.corpo).not.toContain(dado);
  });
});

describe('CA-2: duas falhas temporárias e depois sucesso, com backoff', () => {
  it.each(CANAIS)('$canal: 3 tentativas (falha, falha, sucesso), intervalos mínimos crescentes e 3 chamadas', async (c) => {
    const s = await criarCenarioMensagem({ revisao: c.revisao });
    guardar(s);
    await forcar(c, 2, 'temporaria');
    const r = await registrarEEnfileirar(p, s, c.tipo);
    await esperarMensagem(r.mensagemId, 'enviada', 30_000);
    const t = await lerTentativas(r.mensagemId);
    expect(t.map((x) => [x.numero, x.resultado, x.erroCodigo])).toEqual([
      [1, 'falha', c.codigo.temporaria],
      [2, 'falha', c.codigo.temporaria],
      [3, 'sucesso', null],
    ]);
    expect(t[0].erroDetalhe).toBe('falha temporária');
    const d1 = t[1].iniciadaEm.getTime() - t[0].iniciadaEm.getTime();
    const d2 = t[2].iniciadaEm.getTime() - t[1].iniciadaEm.getTime();
    // Atraso de 1 s com backoff exponencial: a 2ª espera é de pelo menos o dobro da 1ª configurada.
    expect(d1).toBeGreaterThanOrEqual(900);
    expect(d2).toBeGreaterThanOrEqual(1900);
    expect(await chamadasDoCanal(c, s, r.chave)).toBe(3);
    if (c.canal === 'whatsapp') expect((await chamadasDaChave(r.chave)).map((x) => x.resultado)).toEqual(['falha', 'falha', 'sucesso']);
    else expect(await emailsPara(s.email)).toHaveLength(1);
    const job = await esperarJob(p, 'whatsapp-reserva', p.jobs.at(-1)!);
    expect(job.state).toBe('completed');
  }, 40_000);
});

describe('CA-17: falha permanente', () => {
  it.each(CANAIS)('$canal: 1 tentativa, falhou na hora, sem retry do pg-boss e o job completed', async (c) => {
    const s = await criarCenarioMensagem({ revisao: c.revisao });
    guardar(s);
    await forcar(c, 1, 'permanente');
    const r = await registrarEEnfileirar(p, s, c.tipo);
    const m = await esperarMensagem(r.mensagemId, 'falhou');
    expect(m.erroCodigo).toBe(c.codigo.permanente);
    const t = await lerTentativas(r.mensagemId);
    expect(t.map((x) => [x.resultado, x.erroDetalhe])).toEqual([['falha', 'falha permanente']]);
    const job = await esperarJob(p, 'whatsapp-reserva', p.jobs.at(-1)!);
    expect(job.state).toBe('completed');
    expect(job.retryCount).toBe(0);
    expect(await chamadasDoCanal(c, s, r.chave)).toBe(1);
  });
});

describe('CA-5: duas remarcações distintas', () => {
  it('revisões 1 e 2, ambas enviadas, com chaves diferentes', async () => {
    const s = await criarCenarioMensagem({ revisao: 1 });
    guardar(s);
    const r1 = await registrarEEnfileirar(p, s, 'remarcacao');
    await esperarMensagem(r1.mensagemId, 'enviada');
    await mudarReserva(s.reservaId, { revisao: 2 });
    const r2 = await registrarEEnfileirar(p, s, 'remarcacao');
    await esperarMensagem(r2.mensagemId, 'enviada');
    expect(r1.mensagemId).not.toBe(r2.mensagemId);
    expect([r1.chave, r2.chave]).toEqual([`${s.reservaId}:remarcacao:1`, `${s.reservaId}:remarcacao:2`]);
    expect(await emailsPara(s.email)).toHaveLength(2);
  });
});

describe('CA-13: cliente anonimizada entre o registro e o envio', () => {
  it.each([
    ['lembrete', { revisao: 0, status: 'confirmado' as const }],
    ['remarcacao', { revisao: 1, status: 'confirmado' as const }],
    ['cancelamento', { revisao: 1, status: 'cancelado' as const }],
    ['convite_avaliacao', { revisao: 0, status: 'concluido' as const, consentimentoConvite: true }],
  ] as const)('%s pendente → cancelada_anonimizacao, sem chamada e sem tentativa de sucesso', async (tipo, opcoes) => {
    const s = await criarCenarioMensagem(opcoes);
    guardar(s);
    const r = await registrar(s, tipo);
    expect(r.estado).toBe('pendente');
    await anonimizarCliente(s.clienteId);
    await enfileirarMensagens([r], { enfileirar: p.enfileirar });
    const m = await esperarMensagem(r.mensagemId, 'cancelada_anonimizacao');
    expect(m).toMatchObject({ destinatarioE164: null, destinatarioEmail: null, parametros: null });
    expect((await lerTentativas(r.mensagemId)).filter((t) => t.resultado === 'sucesso')).toEqual([]);
    expect(await chamadasDaChave(r.chave)).toEqual([]);
    expect(await emailsPara(s.email)).toEqual([]);
  });
});

describe('CA-14: consentimento que deixa de existir antes do envio', () => {
  it.each([
    ['lembrete', 0, 'sem_consentimento_lembrete'],
    ['remarcacao', 1, 'sem_consentimento'],
  ] as const)('%s com a linha de consentimento apagada → nao_enviada no envio, sem chamada', async (tipo, revisao, erroCodigo) => {
    const s = await criarCenarioMensagem({ revisao });
    guardar(s);
    const r = await registrar(s, tipo);
    await obterPrisma().consentimento.deleteMany({ where: { clienteId: s.clienteId } });
    await enfileirarMensagens([r], { enfileirar: p.enfileirar });
    const m = await esperarMensagem(r.mensagemId, 'nao_enviada');
    expect(m).toMatchObject({ erroCodigo, destinatarioE164: null, destinatarioEmail: null });
    expect(await lerTentativas(r.mensagemId)).toEqual([]);
    expect(await chamadasDaChave(r.chave)).toEqual([]);
    expect(await emailsPara(s.email)).toEqual([]);
  });
});

describe('CA-15 e CA-7: mensagem obsoleta termina sem enviar', () => {
  it('lembrete com a reserva toda cancelada; remarcacao com o item cancelado; convite com a reserva ainda confirmada', async () => {
    const a = await criarCenarioMensagem();
    const b = await criarCenarioMensagem({ revisao: 1 });
    const c = await criarCenarioMensagem({ consentimentoConvite: true });
    guardar(a);
    guardar(b);
    guardar(c);
    const ra = await registrar(a, 'lembrete');
    const rb = await registrar(b, 'remarcacao');
    const rc = await registrar(c, 'convite_avaliacao');
    await mudarReserva(a.reservaId, { status: 'cancelado', revisao: 1 });
    await mudarReserva(b.reservaId, { status: 'cancelado' });
    await enfileirarMensagens([ra, rb, rc], { enfileirar: p.enfileirar });
    for (const r of [ra, rb, rc]) {
      const m = await esperarMensagem(r.mensagemId, 'substituida');
      expect(m.erroCodigo).toBe('obsoleta');
      expect(await chamadasDaChave(r.chave)).toEqual([]);
      expect(await lerTentativas(r.mensagemId)).toEqual([]);
    }
    for (const x of [a, b, c]) expect(await emailsPara(x.email)).toEqual([]);
  });

  it('CA-7: a revisão 1 já estava na fila quando a 2 foi registrada: o job dela termina sem chamar o adaptador', async () => {
    const s = await criarCenarioMensagem({ revisao: 1 });
    guardar(s);
    await p.parar();
    const r1 = await registrar(s, 'remarcacao');
    await enfileirarMensagens([r1], { enfileirar: p.enfileirar });
    const jobDaRev1 = p.jobs.at(-1)!;
    await mudarReserva(s.reservaId, { revisao: 2 });
    const r2 = await registrarESubstituir(s, 'remarcacao');
    expect((await lerMensagem(r1.mensagemId)).estado).toBe('substituida');
    await enfileirarMensagens([r2], { enfileirar: p.enfileirar });
    await p.iniciar();
    await esperarMensagem(r2.mensagemId, 'enviada');
    expect((await esperarJob(p, 'whatsapp-reserva', jobDaRev1)).state).toBe('completed');
    expect(await emailsPara(s.email)).toHaveLength(1);
    expect((await lerMensagem(r1.mensagemId)).estado).toBe('substituida');
  }, 40_000);
});

describe('CA-20: salão suspenso', () => {
  it('o cancelamento da equipe é enviado normalmente', async () => {
    const s = await criarCenarioMensagem({ status: 'cancelado', revisao: 1 });
    guardar(s);
    await obterPrisma().salao.update({ where: { id: s.salaoId }, data: { suspensoManualEm: new Date() } });
    const r = await registrarEEnfileirar(p, s, 'cancelamento');
    await esperarMensagem(r.mensagemId, 'enviada');
    expect(await emailsPara(s.email)).toHaveLength(1);
  });
});

describe('CA-27: o pipeline só escreve em mensagem e mensagem_tentativa', () => {
  it('reserva, itens, cliente, consentimento e salão ficam idênticos com mensagens enviada, substituida e falhou', async () => {
    const s = await criarCenarioMensagem({ revisao: 1 });
    const f = await criarCenarioMensagem();
    guardar(s);
    guardar(f);
    const antesS = await checksumDeTabelas(TABELAS_INTOCAVEIS, s.salaoId);
    const antesF = await checksumDeTabelas(TABELAS_INTOCAVEIS, f.salaoId);
    const ok = await registrarEEnfileirar(p, s, 'remarcacao');
    // Convite com a reserva ainda confirmada: obsoleto no envio (D-050 RN-30).
    const obsoleta = await criarMensagem({ salaoId: s.salaoId, reservaId: s.reservaId, tipo: 'convite_avaliacao', revisao: 0, destinatarioEmail: s.email });
    await enfileirarMensagens(
      [{ criada: true, mensagemId: obsoleta, tipo: 'convite_avaliacao', revisao: 0, estado: 'pendente', chave: `${s.reservaId}:convite_avaliacao:0`, precisaEnfileirar: true }],
      { enfileirar: p.enfileirar },
    );
    await p.simulado.forcarFalhas(1, 'permanente');
    const falha = await registrarEEnfileirar(p, f, 'lembrete');
    await esperarMensagem(ok.mensagemId, ['enviada', 'falhou']);
    await esperarMensagem(obsoleta, 'substituida');
    await esperarMensagem(falha.mensagemId, ['falhou', 'enviada']);
    expect(await checksumDeTabelas(TABELAS_INTOCAVEIS, s.salaoId)).toEqual(antesS);
    expect(await checksumDeTabelas(TABELAS_INTOCAVEIS, f.salaoId)).toEqual(antesF);
  });
});

describe('CA-21: nenhum log com dado pessoal', () => {
  it('as linhas do worker e do console só têm os campos permitidos e nenhum telefone, e-mail, nome ou parâmetro', async () => {
    const linhas = p.logs();
    expect(linhas.length).toBeGreaterThan(0);
    const texto = linhas.join('\n');
    expect(texto).not.toMatch(/@|https?:/);
    for (const dado of pessoais) {
      expect(texto, `log contém "${dado}"`).not.toContain(dado);
    }
    const eventos = linhas.map((l) => JSON.parse(l) as Record<string, unknown>).filter((e) => String(e.evento).startsWith('mensagem.'));
    expect(eventos.length).toBeGreaterThan(0);
    const permitidos = new Set(['evento', 'em', 'mensagemId', 'tipo', 'canal', 'revisao', 'tentativa', 'estado', 'erroCodigo']);
    for (const e of eventos) {
      expect(Object.keys(e).filter((k) => !permitidos.has(k)), JSON.stringify(e)).toEqual([]);
    }
  });
});

describe('CA-3: esgotadas as tentativas, a mensagem falha e a reserva fica idêntica', () => {
  it('LIMIT=2: 3 tentativas, falhou, erro_codigo, job completed e checksums iguais', async () => {
    await p.encerrar();
    p = await criarPipeline({ env: { QUEUE_RETRY_LIMIT: '2', QUEUE_RETRY_BACKOFF: 'false' } });
    const s = await criarCenarioMensagem();
    guardar(s);
    const antes = await checksumDeTabelas(TABELAS_INTOCAVEIS, s.salaoId);
    await p.simulado.forcarFalhas(5, 'temporaria');
    const r = await registrarEEnfileirar(p, s, 'lembrete');
    const m = await esperarMensagem(r.mensagemId, 'falhou', 30_000);
    expect(m).toMatchObject({ erroCodigo: 'falha_forcada' });
    const t = await lerTentativas(r.mensagemId);
    expect(t.map((x) => [x.numero, x.resultado])).toEqual([[1, 'falha'], [2, 'falha'], [3, 'falha']]);
    const job = await esperarJob(p, 'whatsapp-reserva', p.jobs.at(-1)!);
    expect(job.state).toBe('completed');
    expect(job.retryCount).toBe(2);
    expect(await chamadasDaChave(r.chave)).toHaveLength(3);
    expect(await checksumDeTabelas(TABELAS_INTOCAVEIS, s.salaoId)).toEqual(antes);
    // sobram falhas forçadas no simulado: limpas pelo afterEach
  }, 40_000);
});
