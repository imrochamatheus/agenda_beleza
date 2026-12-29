import { randomUUID } from 'node:crypto';
import type { PgBoss } from 'pg-boss';

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { criarEmailSimulado } from '@/server/integrations/email/simulado';
import { ErroEnvioEmail } from '@/server/integrations/email/port';
import type { MensagemEmail, PortaEmail } from '@/server/integrations/email/port';
import { criarClienteFila } from '@/server/queue/client';
import type { ClienteFila } from '@/server/queue/client';
import { FILA } from '@/server/queue/filas';
import { gerarTokenRemarcacao } from '@/server/remarcacao-publica/token';
import { segredoDeAvaliacao } from '@/server/avaliacoes/config';
import { criarAvisoRemarcacao } from '@/worker/handlers/aviso-remarcacao';

import { abrirBossDeTeste, envDeTeste, esperar, fecharBoss, iniciarWorkerDeTeste } from '../../support/fila';
import type { WorkerEmTeste } from '../../support/fila';
import { criarCenario, criarComItens, db, reservaDe } from '../reservas/alteracao/apoio';
import { linhasDe, pedir } from '../reservas/visita/apoio';

// D-058 CA-18: worker pg-boss real e e-mail simulado (email_log). Espera por polling, nunca sleep fixo.

let boss: PgBoss;
let fila: ClienteFila;
let worker: WorkerEmTeste | undefined;
let falhas: Error[] = [];
const simulado = criarEmailSimulado();
const email: PortaEmail = {
  async enviar(m: MensagemEmail) {
    const f = falhas.shift();
    if (f) throw f;
    return simulado.enviar(m);
  },
};
const iniciar = async () => {
  worker = await iniciarWorkerDeTeste({ env: { QUEUE_RETRY_LIMIT: '3' }, definicoes: [criarAvisoRemarcacao({ email: () => email })] });
};
const parar = async () => {
  await worker?.encerrar();
  worker = undefined;
};

beforeAll(async () => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  boss = await abrirBossDeTeste();
  await iniciar();
  fila = criarClienteFila(envDeTeste());
}, 60_000);
afterEach(() => {
  falhas = [];
});
afterAll(async () => {
  await parar();
  await fila?.encerrar();
  await fecharBoss(boss);
  vi.restoreAllMocks();
});

async function cenario() {
  const c = await criarCenario();
  const gestor = await db().usuario.findFirstOrThrow({ where: { salaoId: c.s.salaoId, papel: 'gestor' } });
  const { id, itens } = await criarComItens(c, [{ hora: '10:00' }]);
  const deps = { deps: { enfileirar: fila.enfileirar } };
  return { c, gestor, id, item: itens[0], deps };
}
const emails = (para: string) => db().emailLog.findMany({ where: { destinatario: para }, orderBy: { criadoEm: 'asc' } });
const jobDe = async (remarcacaoId: string) =>
  (await boss.findJobs<{ salaoId: string; remarcacaoId: string }>(FILA.avisoRemarcacao, { data: { remarcacaoId } })).at(0);
const fim = (remarcacaoId: string) =>
  esperar(async () => {
    const j = await jobDe(remarcacaoId);
    return j && ['completed', 'failed'].includes(j.state) ? j : null;
  }, 25_000, `o aviso ${remarcacaoId}`);

describe('CA-18: e-mail ao gestor', () => {
  it('sai um e-mail, com antes e depois, e nem job, nem log, nem e-mail têm nome, telefone ou token', async () => {
    const { c, gestor, id, item, deps } = await cenario();
    const r = await pedir(c, id, [{ itemId: item, hora: '15:00' }], deps);
    if (r.resultado !== 'remarcada') throw new Error(r.resultado);
    const job = await fim(r.remarcacaoId);
    expect(job.state).toBe('completed');
    expect(job.data).toEqual({ salaoId: c.s.salaoId, remarcacaoId: r.remarcacaoId });
    const lista = await emails(gestor.email);
    expect(lista).toHaveLength(1);
    expect(lista[0].assunto).toMatch(/^Horário remarcado: agora é \d{2}\/\d{2}\/\d{4} às 15:00$/);
    expect(lista[0].corpo).toMatch(/Antes: [\s\S]*10:00 a[\s\S]*Depois: [\s\S]*15:00 a/);

    const { clienteId } = await reservaDe(id);
    const cliente = await db().cliente.findUniqueOrThrow({ where: { id: clienteId } });
    const token = gerarTokenRemarcacao(segredoDeAvaliacao(), c.s.salaoId, id);
    const tudo = JSON.stringify([job, lista, worker!.log.linhas, worker!.log.erros, vi.mocked(console.info).mock.calls]);
    for (const proibido of [cliente.nome!, cliente.telefoneE164!, cliente.telefoneE164!.slice(3), token, '/remarcar/']) expect(tudo).not.toContain(proibido);
  }, 40_000);

  it('falha temporária é tentada de novo e sai uma vez só; a definitiva termina com log', async () => {
    const a = await cenario();
    falhas = [new ErroEnvioEmail('conexao', true)];
    const r = await pedir(a.c, a.id, [{ itemId: a.item, hora: '15:00' }], a.deps);
    if (r.resultado !== 'remarcada') throw new Error(r.resultado);
    const job = await fim(r.remarcacaoId);
    expect(job).toMatchObject({ state: 'completed', retryCount: 1 });
    expect(await emails(a.gestor.email)).toHaveLength(1);

    const b = await cenario();
    falhas = [new ErroEnvioEmail('recusado', false)];
    const s = await pedir(b.c, b.id, [{ itemId: b.item, hora: '15:00' }], b.deps);
    if (s.resultado !== 'remarcada') throw new Error(s.resultado);
    expect(await fim(s.remarcacaoId)).toMatchObject({ state: 'completed', retryCount: 0 });
    expect(await emails(b.gestor.email)).toHaveLength(0);
    expect(worker!.log.linhas.join('\n')).toContain('aviso_remarcacao.falhou');
  }, 40_000);

  it('duas remarcações seguidas: cada e-mail traz o seu antes e depois, mesmo processado depois das duas', async () => {
    const { c, gestor, id, item, deps } = await cenario();
    await parar();
    expect((await pedir(c, id, [{ itemId: item, hora: '15:00' }], deps)).resultado).toBe('remarcada');
    expect((await pedir(c, id, [{ itemId: item, hora: '16:00' }], { ...deps, revisao: 1 })).resultado).toBe('remarcada');
    await iniciar();
    for (const l of await linhasDe(id)) expect((await fim(l.id)).state).toBe('completed');
    const corpos = (await emails(gestor.email)).map((x) => x.corpo).sort();
    expect(corpos).toHaveLength(2);
    expect(corpos.some((t) => /Antes:[\s\S]*10:00 a[\s\S]*Depois:[\s\S]*15:00 a/.test(t))).toBe(true);
    expect(corpos.some((t) => /Antes:[\s\S]*15:00 a[\s\S]*Depois:[\s\S]*16:00 a/.test(t))).toBe(true);
  }, 60_000);

  it('gestor sem e-mail confirmado ou linha inexistente: nada sai e o job termina', async () => {
    const { c, gestor, id, item, deps } = await cenario();
    await db().usuario.update({ where: { id: gestor.id }, data: { emailConfirmadoEm: null } });
    const r = await pedir(c, id, [{ itemId: item, hora: '15:00' }], deps);
    if (r.resultado !== 'remarcada') throw new Error(r.resultado);
    expect((await fim(r.remarcacaoId)).state).toBe('completed');
    expect(await emails(gestor.email)).toHaveLength(0);
    const solto = randomUUID();
    await fila.enfileirar(FILA.avisoRemarcacao, { salaoId: c.s.salaoId, remarcacaoId: solto }, { chave: solto });
    expect((await fim(solto)).state).toBe('completed');
    expect(worker!.log.linhas.join('\n')).toContain('aviso_remarcacao.sem_destino');
  }, 40_000);

  it('fila fora do ar: a remarcação continua gravada e o log leva só ids', async () => {
    const { c, id, item } = await cenario();
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await pedir(c, id, [{ itemId: item, hora: '15:00' }], { deps: { enfileirar: async () => { throw new Error('segredo-do-banco'); } } });
    expect(r.resultado).toBe('remarcada');
    expect(await linhasDe(id)).toHaveLength(1);
    const saida = JSON.stringify(erro.mock.calls);
    erro.mockRestore();
    expect(saida).toContain('remarcacao.fila_indisponivel');
    expect(saida).not.toContain('segredo-do-banco');
  });
});
