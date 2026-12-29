import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { LIMITE_REMARCACOES_POR_DIA } from '@/config/remarcacao';
import { gerarLinkRemarcacao } from '@/server/remarcacao-publica/link';
import { conferirTokenRemarcacao, lerTokenRemarcacao } from '@/server/remarcacao-publica/token';
import { contextoDeSistema } from '@/server/tenant/context';

import { AGORA, criarCenario, criarComItens, db, forcarStatus, reservaDe, sp, DIA } from '../reservas/alteracao/apoio';
import type { Cenario } from '../reservas/alteracao/apoio';
import { pedir } from '../reservas/visita/apoio';

// D-058 CA-2: `gerarLinkRemarcacao`, o gancho do lembrete (D-057). Só leitura, determinístico, sem log.

const SEGREDO = 'segredo-de-teste-com-32-caracteres-ou-mais';
const link = (c: Cenario, id: string, agora: Date = AGORA) =>
  gerarLinkRemarcacao(c.ctxSistema, id, { agora: () => agora, segredo: () => SEGREDO, appUrl: () => 'https://exemplo.com.br/' });

let saidas: ReturnType<typeof vi.spyOn>[];
beforeAll(() => {
  saidas = (['info', 'log', 'warn', 'error'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
});
afterAll(() => vi.restoreAllMocks());

const slugDe = async (salaoId: string) => (await db().salaoSlug.findFirstOrThrow({ where: { salaoId, atual: true } })).slug;

describe('gerarLinkRemarcacao', () => {
  it('devolve sempre a mesma URL, com o slug atual, inclusive depois de remarcar', async () => {
    const c = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }]);
    const url = await link(c, id);
    const token = url!.split('/').at(-1)!;
    expect(url).toBe(`https://exemplo.com.br/${await slugDe(c.s.salaoId)}/remarcar/${token}`);
    const lido = lerTokenRemarcacao(token)!;
    expect(lido.reservaId).toBe(id);
    expect(conferirTokenRemarcacao(SEGREDO, c.s.salaoId, lido)).toBe(true);
    expect(await link(c, id)).toBe(url);
    expect(await pedir(c, id, [{ itemId: a, hora: '15:00' }])).toMatchObject({ resultado: 'remarcada' });
    expect(await link(c, id)).toBe(url);
    expect(JSON.stringify(saidas.map((s) => s.mock.calls))).not.toContain(token);
  });

  it('existe também quando falta oferta ou o limite do dia acabou (mudam com o tempo)', async () => {
    const c = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }]);
    for (let i = 0; i < LIMITE_REMARCACOES_POR_DIA; i++) {
      expect(await pedir(c, id, [{ itemId: a, hora: i % 2 === 0 ? '15:00' : '10:00' }], { revisao: i })).toMatchObject({ resultado: 'remarcada' });
    }
    expect(await link(c, id)).not.toBeNull();
    await db().servico.update({ where: { id: c.A }, data: { ativo: false } });
    expect(await link(c, id)).not.toBeNull();
  });

  it('é null: cancelada, começada, a menos de 2 h, anonimizada, salão suspenso, outro salão e inexistente', async () => {
    const c = await criarCenario();
    const outro = await criarCenario();
    const { id } = await criarComItens(c, [{ hora: '10:00' }]);
    expect(await link(c, id, sp(DIA, '08:00'))).not.toBeNull();
    expect(await link(c, id, new Date(sp(DIA, '08:00').getTime() + 1))).toBeNull();
    expect(await link(c, id, sp(DIA, '10:00'))).toBeNull();
    expect(await link(outro, id)).toBeNull();
    expect(await gerarLinkRemarcacao(contextoDeSistema(c.s.salaoId, 'teste'), 'x', { agora: () => AGORA })).toBeNull();

    await db().salao.update({ where: { id: c.s.salaoId }, data: { suspensoManualEm: AGORA } });
    expect(await link(c, id)).toBeNull();
    await db().salao.update({ where: { id: c.s.salaoId }, data: { suspensoManualEm: null } });

    const { clienteId } = await reservaDe(id);
    await db().cliente.update({ where: { id: clienteId }, data: { nome: null, telefoneE164: null, email: null, anonimizadaEm: AGORA } });
    expect(await link(c, id)).toBeNull();

    const outra = await criarComItens(c, [{ hora: '14:00' }]);
    await forcarStatus(outra.id, outra.itens[0], 'cancelado');
    expect(await link(c, outra.id)).toBeNull();
  });

  it('sem dependências usa o relógio, o segredo e a APP_URL do ambiente', async () => {
    const c = await criarCenario();
    const { id } = await criarComItens(c, [{ hora: '10:00' }]);
    await db().$executeRaw`UPDATE reserva_item SET inicio = now() + interval '3 days', fim = now() + interval '3 days' + duracao_min * interval '1 minute', ocupado_ate = now() + interval '3 days' + duracao_min * interval '1 minute' WHERE reserva_id = ${id}::uuid`;
    expect(await gerarLinkRemarcacao(c.ctxSistema, id)).toMatch(/^https?:\/\/[^/]+\/[^/]+\/remarcar\/[A-Za-z0-9_-]{64}$/);
  });
});
