import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { enviarRemarcacao } from '@/server/remarcacao-publica/servico';

import { AGORA, criarCenario, criarComItens, db, DIA, forcarStatus, itemDe, mensagensDe, reservaDe, sp } from '../reservas/alteracao/apoio';
import { linhasDe, pedir } from '../reservas/visita/apoio';

import { abrir, acessoDe, camposDe, chave, como, enviar, livre, valor } from './apoio';

// D-058 T-6: CA-12, CA-14, CA-17 e CA-21 pelo serviço do envio (o que a casca da ação chama).

let info: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  info = vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterAll(() => vi.restoreAllMocks());

const D3 = { ano: 2026, mes: 12, dia: 3 };

describe('envio', () => {
  it('confirma o que a conferência mostrou e, repetido, responde o mesmo sucesso sem gravar de novo', async () => {
    const c = await criarCenario();
    const { id } = await criarComItens(c, [{ hora: '10:00' }, { hora: '11:00', servicoId: c.C, profissionalId: c.bia }]);
    // A ordem se inverte: o item 1 passa a ser o primeiro do dia (por isso o envio leva o id do item).
    const campos = camposDe(await abrir(c, id, { data: chave(D3), h0: valor(c.ana, '15:00', D3), h1: valor(c.bia, '09:00', D3) }));
    const v = como(await enviar(c, id, campos), 'sucesso');
    expect(v.atual).toMatchObject({ data: chave(D3), itens: [{ servicoNome: 'C', inicioIso: sp(D3, '09:00').toISOString() }, { servicoNome: 'A' }] });
    expect(await enviar(c, id, campos)).toEqual(v);
    expect(await linhasDe(id)).toHaveLength(1);
    expect((await mensagensDe(id)).filter((m) => m.tipo === 'remarcacao')).toHaveLength(1);
    // O link continua valendo e mostra o novo horário.
    expect(await abrir(c, id)).toMatchObject({ tela: 'dia', atual: { data: chave(D3) } });
  });

  it('horário tomado: diz qual caiu, com horários atualizados, e nada muda; dois tomados viram dois blocos', async () => {
    const c = await criarCenario();
    const { id, itens } = await criarComItens(c, [{ hora: '10:00' }, { hora: '11:00', servicoId: c.C, profissionalId: c.bia }]);
    const campos = camposDe(await abrir(c, id, { data: chave(D3), h0: valor(c.ana, '15:00', D3), h1: valor(c.bia, '16:00', D3) }));
    await criarComItens(c, [{ hora: '15:00', data: D3 }]);
    const v = como(await enviar(c, id, campos), 'reescolha');
    expect(v).toMatchObject({
      data: chave(D3),
      mantidos: [{ servicoNome: 'C', profissionalNome: 'Bia' }],
      itens: [{ indice: 0, servicoNome: 'A', horarioAnteriorIso: sp(D3, '15:00').toISOString(), profissionalAnteriorNome: 'Ana' }],
      consulta: { h: [null, valor(c.bia, '16:00', D3)] },
    });
    expect(v.itens[0].profissionais.find((p) => p.id === c.ana)!.horarios).not.toContain(sp(D3, '15:00').toISOString());
    expect(JSON.stringify(v)).not.toMatch(/preco|duracao/i);
    await criarComItens(c, [{ hora: '16:00', data: D3, profissionalId: c.bia }]);
    expect(como(await enviar(c, id, campos), 'reescolha').itens.map((i) => i.indice)).toEqual([0, 1]);
    expect((await itemDe(itens[0])).inicio).toEqual(sp(DIA, '10:00'));
    expect(await linhasDe(id)).toHaveLength(0);
  });

  it('aba antiga: mostra como está agora, com o aviso', async () => {
    const c = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }]);
    const campos = camposDe(await abrir(c, id, { data: chave(D3), h0: valor(c.ana, '15:00', D3) }));
    await pedir(c, id, [{ itemId: a, hora: '17:00' }]);
    expect(await enviar(c, id, campos)).toMatchObject({ tela: 'dia', mudou: true, atual: { itens: [{ inicioIso: sp(DIA, '17:00').toISOString() }] } });
  });

  it('igual ao atual, prazo vencido, suspenso, cancelada e link trocado', async () => {
    const c = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }]);
    const igual = { revisao: '0', i0: a, h0: valor(c.ana, '10:00') };
    const outro = { revisao: '0', i0: a, h0: valor(c.ana, '15:00') };
    expect(await enviar(c, id, igual)).toMatchObject({ tela: 'conferencia', igual: true, envio: { itens: [] } });
    expect(await enviar(c, id, outro, sp(DIA, '09:00'))).toMatchObject({ tela: 'so_consulta', causa: 'prazo' });
    await db().salao.update({ where: { id: c.s.salaoId }, data: { suspensoManualEm: AGORA } });
    expect(await enviar(c, id, outro)).toMatchObject({ tela: 'so_consulta', causa: 'outra' });
    await db().salao.update({ where: { id: c.s.salaoId }, data: { suspensoManualEm: null } });
    const alheia = await criarComItens(await criarCenario(), [{ hora: '10:00' }]);
    expect(await enviar(c, alheia.id, outro)).toEqual({ tela: 'invalido' });
    await forcarStatus(id, a, 'cancelado');
    expect(await enviar(c, id, outro)).toEqual({ tela: 'invalido' });
    expect(await enviar(c, id, {})).toEqual({ tela: 'invalido' });
    expect(await linhasDe(id)).toHaveLength(0);
  });

  it('envio forjado: item de outra reserva, item a mais, profissional de outro salão, fora da jornada', async () => {
    const c = await criarCenario();
    const alheio = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }]);
    const outra = await criarComItens(c, [{ hora: '12:00' }]);
    const h0 = valor(c.ana, '15:00');
    expect(await enviar(c, id, { revisao: '0', i0: outra.itens[0], h0 })).toMatchObject({ tela: 'dia', mudou: true });
    expect(await enviar(c, id, { revisao: '0', i0: a, h0, i1: outra.itens[0], h1: h0 })).toMatchObject({ tela: 'dia', mudou: true });
    expect(await enviar(c, id, { revisao: 'x', i0: a, h0 })).toMatchObject({ tela: 'dia', mudou: true });
    expect((await enviar(c, id, { revisao: '0', i0: a, h0: valor(alheio.ana, '15:00') })).tela).toBe('reescolha');
    expect((await enviar(c, id, { revisao: '0', i0: a, h0: valor(c.ana, '03:00') })).tela).toBe('reescolha');
    expect((await reservaDe(id)).revisao).toBe(0);
    expect((await reservaDe(outra.id)).revisao).toBe(0);
  });

  it('limite: escopo próprio, antes de tudo; a resposta da ação não consome outra cota', async () => {
    const c = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }]);
    const params = { revisao: '9', i0: a, h0: valor(c.ana, '15:00') };
    const limitar = vi.fn(livre);
    expect(await enviar(c, id, params, AGORA, { limitar })).toMatchObject({ mudou: true });
    expect(limitar.mock.calls).toEqual([['teste', 'reserva', AGORA]]);
    const negar = async () => ({ permitido: false as const, reiniciaEm: AGORA });
    expect(await enviar(c, id, params, AGORA, { limitar: negar })).toEqual({ tela: 'limitado' });
  });

  it('erro inesperado vira `falha`; o log não leva token, telefone nem a mensagem do erro', async () => {
    const c = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }]);
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const acesso = await acessoDe(c, id);
    const v = await enviarRemarcacao({ ...acesso, ip: 't', params: { revisao: '0', i0: a, h0: valor(c.ana, '15:00') } }, AGORA, {
      limitar: livre,
      aposRevalidar: async () => {
        throw new Error('detalhe-interno');
      },
    });
    const saida = JSON.stringify([erro.mock.calls, info.mock.calls]);
    erro.mockRestore();
    expect(v).toEqual({ tela: 'falha' });
    expect(saida).toContain('remarcacao.falha');
    for (const p of ['detalhe-interno', acesso.token, '+55']) expect(saida).not.toContain(p);
    expect((await reservaDe(id)).revisao).toBe(0);
  });
});
