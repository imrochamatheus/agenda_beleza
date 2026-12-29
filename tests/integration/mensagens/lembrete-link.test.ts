import { afterAll, beforeEach, expect, it, vi } from 'vitest';

import { gerarLinkRemarcacao } from '@/server/remarcacao-publica/link';
import { abrirRemarcacao, enviarRemarcacao } from '@/server/remarcacao-publica/servico';
import { criarWhatsappReserva } from '@/worker/handlers/whatsapp-reserva';

import { chamadasDaChave, lerMensagem, registrarConsentimento } from '../../support/mensagens';
import { slugNovo } from '../../support/sql';
import { camposDe, livre, valor } from '../remarcacao-publica/apoio';
import { criarCenario, criarComItens, db, DIA, filaEspia, itemDe, sp } from '../reservas/alteracao/apoio';

import { cenarioParaLembrar, enviarEm, inicioNovo, A, antes, lembretesDe, simulado, varrer } from './apoio-lembretes';

// D-056 + D-058: do lembrete à página, com os serviços reais dos dois lados e relógio injetado.

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterAll(() => vi.restoreAllMocks());

const LINK = /^\(71\) 99999-0000 ou mude pelo link (https?:\/\/\S+)$/;
const contatoDe = async (chave: string) => (await chamadasDaChave(chave))[0].parametros.contato;

it('o link do lembrete abre a reserva, muda o horário, e o novo horário ganha outro lembrete', async () => {
  const c = await criarCenario();
  await db().salao.update({ where: { id: c.s.salaoId }, data: { whatsappE164: '+5571999990000' } });
  const { id, itens: [item] } = await criarComItens(c, [{ hora: '10:00' }]);
  const { clienteId } = await db().reserva.findUniqueOrThrow({ where: { id } });
  await registrarConsentimento(c.s.salaoId, clienteId, 'mensagens_reserva', true);
  const criado = antes(sp(DIA, '10:00'), 5 * A);
  await db().reservaItem.updateMany({ where: { reservaId: id }, data: { atualizadoEm: criado } });

  const agora = antes(sp(DIA, '10:00'), A);
  const comRelogio = (quando: Date) => ({
    gerarLinkRemarcacao: (ctx: Parameters<typeof gerarLinkRemarcacao>[0], r: string) => gerarLinkRemarcacao(ctx, r, { agora: () => quando }),
  });
  await varrer(agora);
  const [primeiro] = await lembretesDe(id);
  await enviarEm(primeiro.id, agora, 1, 5, A, comRelogio(agora));
  expect((await lerMensagem(primeiro.id)).estado).toBe('enviada');

  const link = LINK.exec(await contatoDe(`${id}:lembrete:0`))![1];
  const [, slug, rota, token] = new URL(link).pathname.split('/');
  expect(rota).toBe('remarcar');

  // Dois dias depois do horário original: longe o bastante para o novo lembrete.
  const novo = { ...DIA, dia: DIA.dia + 2 };
  const data = `${novo.ano}-${String(novo.mes).padStart(2, '0')}-${String(novo.dia).padStart(2, '0')}`;
  const pedido = { slug, token, ip: 'teste' };
  const { visao } = await abrirRemarcacao({ ...pedido, params: { data, h0: valor(c.ana, '15:00', novo) } }, agora, { limitar: livre });
  const fim = await enviarRemarcacao({ ...pedido, params: camposDe(visao) }, agora, { limitar: livre, enfileirar: filaEspia().enfileirar });
  expect(fim.tela).toBe('sucesso');
  expect((await itemDe(item)).inicio).toEqual(sp(novo, '15:00'));

  const depois = antes(sp(novo, '15:00'), A);
  await varrer(depois);
  const lembretes = await lembretesDe(id);
  expect(lembretes.map((m) => m.revisao)).toEqual([0, 1]);
  await enviarEm(lembretes[1].id, depois, 1, 5, A, comRelogio(depois));
  expect(await contatoDe(`${id}:lembrete:1`)).toContain(link);
});

it('o worker de produção usa o gerador real, e salão suspenso recebe só o número', async () => {
  const casos = [
    { suspenso: false, esperado: LINK },
    { suspenso: true, esperado: /^\(71\) 99999-0000$/ },
  ];
  for (const { suspenso, esperado } of casos) {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio });
    await db().salao.update({ where: { id: s.salaoId }, data: { whatsappE164: '+5571999990000', suspensoManualEm: suspenso ? new Date() : null } });
    await db().salaoSlug.create({ data: { salaoId: s.salaoId, slug: slugNovo(), atual: true } });
    const agora = antes(inicio, A);
    await varrer(agora);
    const [m] = await lembretesDe(s.reservaId);
    const handler = criarWhatsappReserva({ whatsapp: () => simulado, agora: () => agora, antecedenciaLembreteMs: () => A });
    await handler.processar(
      { mensagemId: m.id },
      { id: 'j', fila: 'whatsapp-reserva', tentativa: 1, tentativasMaximas: 5, agendadoPara: agora, sinal: new AbortController().signal, log: () => {} },
    );
    expect(await contatoDe(`${s.reservaId}:lembrete:0`)).toMatch(esperado);
  }
});
