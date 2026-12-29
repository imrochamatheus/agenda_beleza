import { createHash } from 'node:crypto';

import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PaginaRemarcar from '@/app/(publico)/[slug]/remarcar/[token]/page';
import { segredoDeAvaliacao } from '@/server/avaliacoes/config';
import { gerarToken } from '@/server/avaliacoes/token';
import { anonimizarCliente } from '@/server/clientes/anonimizar';
import { abrirRemarcacao, enviarRemarcacao } from '@/server/remarcacao-publica/servico';
import { gerarTokenRemarcacao, lerTokenRemarcacao, conferirTokenRemarcacao } from '@/server/remarcacao-publica/token';
import { cancelarTodos } from '@/server/reservas/cancelar-todos';

import { AGORA, conferirDerivados, criarCenario, criarComItens, db, DIA, forcarStatus, itemDe, mensagensDe, reservaDe, sp } from '../reservas/alteracao/apoio';
import type { Cenario } from '../reservas/alteracao/apoio';
import { linhasDe } from '../reservas/visita/apoio';

import { abrir, acessoDe, camposDe, chave, como, enviar, livre, valor } from './apoio';

// D-058, tester: cenários adversariais pelo mesmo serviço que a página e a ação chamam, com PostgreSQL real.

vi.mock('next/headers', () => ({ headers: async () => new Headers() }));

const D3 = { ano: 2026, mes: 12, dia: 3 };
const INVALIDO = { tela: 'invalido' };

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Tudo o que uma remarcação poderia mudar no salão. */
async function retrato(c: Cenario) {
  const onde = { where: { salaoId: c.s.salaoId }, orderBy: { id: 'asc' as const } };
  const partes = await Promise.all([db().reserva.findMany(onde), db().reservaItem.findMany(onde), db().mensagem.findMany(onde), db().reservaRemarcacaoCliente.findMany(onde), db().cliente.findMany(onde)]);
  return createHash('sha256').update(JSON.stringify(partes)).digest('hex');
}

const trocarBit = (token: string, bit: number) => {
  const b = Buffer.from(token, 'base64url');
  b[bit >> 3] ^= 1 << (bit & 7);
  return b.toString('base64url');
};

describe('token', () => {
  it('cada um dos 384 bits (id e MAC) invertido deixa de valer', async () => {
    const c = await criarCenario();
    const { id } = await criarComItens(c, [{ hora: '10:00' }]);
    const a = await acessoDe(c, id);
    const seg = segredoDeAvaliacao();
    for (let bit = 0; bit < 384; bit++) {
      const lido = lerTokenRemarcacao(trocarBit(a.token, bit));
      expect(lido !== null && conferirTokenRemarcacao(seg, c.s.salaoId, lido), `bit ${bit}`).toBe(false);
    }
    const antes = await retrato(c);
    const campos = camposDe(await abrir(c, id, { data: chave(D3), h0: valor(c.ana, '15:00', D3) }));
    for (const bit of [0, 60, 127, 128, 300, 383]) {
      const token = trocarBit(a.token, bit);
      expect((await abrirRemarcacao({ slug: a.slug, token, params: {}, ip: 't' }, AGORA, { limitar: livre })).visao).toEqual(INVALIDO);
      expect(await enviarRemarcacao({ slug: a.slug, token, params: campos, ip: 't' }, AGORA, { limitar: livre })).toEqual(INVALIDO);
    }
    expect(await retrato(c)).toBe(antes);
  });

  it('token de outro salão, id de reserva alheia assinado para este salão e token de avaliação: inválidos no GET e no envio', async () => {
    const c = await criarCenario();
    const outro = await criarCenario();
    const minha = await criarComItens(c, [{ hora: '10:00' }]);
    const alheia = await criarComItens(outro, [{ hora: '10:00' }]);
    const { slug } = await acessoDe(c, minha.id);
    const seg = segredoDeAvaliacao();
    const antes = [await retrato(c), await retrato(outro)];
    const params = { revisao: '0', i0: alheia.itens[0], h0: valor(outro.ana, '15:00') };
    const tokens = [
      gerarTokenRemarcacao(seg, outro.s.salaoId, alheia.id),
      gerarTokenRemarcacao(seg, outro.s.salaoId, minha.id),
      // Assinado certo para este salão, mas a reserva é do outro: só a consulta escopada segura.
      gerarTokenRemarcacao(seg, c.s.salaoId, alheia.id),
      gerarToken(seg, c.s.salaoId, minha.id),
      gerarToken(seg, c.s.salaoId, minha.id).padEnd(64, 'A'),
    ];
    for (const token of tokens) {
      expect((await abrirRemarcacao({ slug, token, params: {}, ip: 't' }, AGORA, { limitar: livre })).visao).toEqual(INVALIDO);
      expect(await enviarRemarcacao({ slug, token, params, ip: 't' }, AGORA, { limitar: livre })).toEqual(INVALIDO);
    }
    expect([await retrato(c), await retrato(outro)]).toEqual(antes);
  });
});

describe('envio forjado', () => {
  it('bloqueio do profissional, sem vínculo, passado, fora da grade e da janela, e datas extremas: nada muda e nunca é `falha`', async () => {
    const c = await criarCenario();
    const { id, itens: [b] } = await criarComItens(c, [{ hora: '10:00', servicoId: c.B }]);
    await db().bloqueio.create({ data: { salaoId: c.s.salaoId, profissionalId: c.ana, inicio: sp(D3, '14:00'), fim: sp(D3, '15:00') } });
    const antes = await retrato(c);
    const com = (h0: string) => ({ revisao: '0', i0: b, h0 });
    // 45 min: 13:30 invade o bloqueio que começa às 14:00.
    const alvos: Record<string, string> = {
      'invade o bloqueio': valor(c.ana, '13:30', D3),
      'dentro do bloqueio': valor(c.ana, '14:15', D3),
      'Bia não faz B': valor(c.bia, '11:00', D3),
      'fora da grade': valor(c.ana, '11:07', D3),
      'termina depois da jornada': valor(c.ana, '18:30', D3),
      passado: valor(c.ana, '10:00', { ano: 2026, mes: 11, dia: 19 }),
      'depois da janela': valor(c.ana, '10:00', { ano: 2027, mes: 2, dia: 1 }),
      'ano 1970': `${c.ana}_1970-01-01T12:00:00.000Z`,
      'ano 9999': `${c.ana}_9999-12-31T23:45:00.000Z`,
    };
    for (const [nome, h0] of Object.entries(alvos)) {
      const v = await enviar(c, id, com(h0));
      expect(v.tela, nome).not.toBe('sucesso');
      expect(v.tela, nome).not.toBe('falha');
      expect(await retrato(c), nome).toBe(antes);
    }
    expect((await enviar(c, id, com(valor(c.ana, '15:00', D3)))).tela).toBe('sucesso');
  });

  it('jornada, bloqueio e vínculo mudados entre a conferência e o envio são respeitados', async () => {
    const c = await criarCenario();
    const { id } = await criarComItens(c, [{ hora: '10:00' }]);
    const campos = camposDe(await abrir(c, id, { data: chave(D3), h0: valor(c.bia, '15:00', D3) }));
    const antes = await retrato(c);
    const bloqueio = await db().bloqueio.create({ data: { salaoId: c.s.salaoId, profissionalId: c.bia, inicio: sp(D3, '15:15'), fim: sp(D3, '16:00') } });
    expect((await enviar(c, id, campos)).tela).toBe('reescolha');
    await db().bloqueio.delete({ where: { id: bloqueio.id } });
    await db().profissional.update({ where: { id: c.bia }, data: { ativo: false } });
    expect((await enviar(c, id, campos)).tela).toBe('reescolha');
    expect(await retrato(c)).toBe(antes);
    await db().profissional.update({ where: { id: c.bia }, data: { ativo: true } });
    expect((await enviar(c, id, campos)).tela).toBe('sucesso');
  });
});

describe('visita inteira', () => {
  it('três serviços em rodízio, com intervalo do salão e dois profissionais, num só envio', async () => {
    const c = await criarCenario({ intervaloMin: 15 });
    // A (30) e B (45) com Ana, C (20) com Bia; depois: B no lugar de A, C com a Ana no antigo lugar de B, A com a Bia.
    const { id, itens: [a, b, x] } = await criarComItens(c, [
      { hora: '09:00' },
      { hora: '10:00', servicoId: c.B },
      { hora: '11:00', servicoId: c.C, profissionalId: c.bia },
    ]);
    const params = { data: chave(), h0: valor(c.bia, '11:00'), h1: valor(c.ana, '09:00'), h2: valor(c.ana, '10:00') };
    const v = como(await enviar(c, id, camposDe(await abrir(c, id, params))), 'sucesso');
    expect(v.atual.itens.map((i) => [i.servicoNome, i.profissionalNome])).toEqual([['B', 'Ana'], ['C', 'Ana'], ['A', 'Bia']]);
    const [ia, ib, ix] = [await itemDe(a), await itemDe(b), await itemDe(x)];
    expect([ia.inicio, ib.inicio, ix.inicio]).toEqual([sp(DIA, '11:00'), sp(DIA, '09:00'), sp(DIA, '10:00')]);
    for (const i of [ia, ib, ix]) {
      expect(i).toMatchObject({ status: 'confirmado', revisao: 1 });
      expect(i.ocupadoAte.getTime() - i.fim.getTime()).toBe(15 * 60_000);
    }
    await conferirDerivados(id);
    // O intervalo do salão vale entre itens da própria reserva com o mesmo profissional.
    const colado = { revisao: '1', i0: b, h0: valor(c.ana, '09:00'), i1: x, h1: valor(c.ana, '09:45'), i2: a, h2: valor(c.bia, '11:00') };
    expect((await enviar(c, id, colado)).tela).toBe('reescolha');
    expect((await reservaDe(id)).revisao).toBe(1);
  });

  it('duração do cadastro menor ou maior que a gravada: vale a gravada, na oferta e no envio', async () => {
    const c = await criarCenario();
    const { id, itens: [a] } = await criarComItens(c, [{ hora: '10:00' }]);
    await db().servico.update({ where: { id: c.A }, data: { duracaoMin: 15 } });
    const horarios = async () => {
      const v = como(await abrir(c, id, { data: chave(D3) }), 'servico');
      return v.profissionais.find((p) => p.id === c.ana)!.horarios;
    };
    expect((await horarios()).at(-1)).toBe(sp(D3, '18:30').toISOString());
    expect((await enviar(c, id, { revisao: '0', i0: a, h0: valor(c.ana, '18:45', D3) })).tela).toBe('reescolha');
    await db().servico.update({ where: { id: c.A }, data: { duracaoMin: 120 } });
    expect((await horarios()).at(-1)).toBe(sp(D3, '18:30').toISOString());
    expect((await enviar(c, id, { revisao: '0', i0: a, h0: valor(c.ana, '18:30', D3) })).tela).toBe('sucesso');
    expect(await itemDe(a)).toMatchObject({ fim: sp(D3, '19:00'), duracaoMin: 30, precoCentavos: 5000 });
  });

  it('prazo de 2 h pela página e pelo envio: no instante exato muda; 1 ms depois, não', async () => {
    const c = await criarCenario();
    const { id } = await criarComItens(c, [{ hora: '14:00' }]);
    const limite = sp(DIA, '12:00');
    const depois = new Date(limite.getTime() + 1);
    const campos = camposDe(await abrir(c, id, { data: chave(D3), h0: valor(c.ana, '15:00', D3) }, limite));
    expect(await abrir(c, id, {}, depois)).toMatchObject({ tela: 'so_consulta', causa: 'prazo' });
    expect(await enviar(c, id, campos, depois)).toMatchObject({ tela: 'so_consulta', causa: 'prazo' });
    expect((await enviar(c, id, campos, limite)).tela).toBe('sucesso');
  });

  it('dois envios simultâneos com escolhas diferentes: um grava e o outro mostra o agendamento que ficou', async () => {
    const c = await criarCenario();
    for (let volta = 0; volta < 10; volta++) {
      const { id } = await criarComItens(c, [{ hora: '10:00' }]);
      const q = async (prof: string, hora: string) => camposDe(await abrir(c, id, { data: chave(D3), h0: valor(prof, hora, D3) }));
      const [um, dois] = [await q(c.ana, '15:00'), await q(c.bia, '16:00')];
      const r = await Promise.all([enviar(c, id, um), enviar(c, id, dois)]);
      expect(r.map((v) => v.tela).sort()).toEqual(['dia', 'sucesso']);
      const [x, y] = r as { atual?: unknown }[];
      expect(x.atual).toEqual(y.atual);
      expect(await linhasDe(id)).toHaveLength(1);
      expect((await mensagensDe(id)).filter((m) => m.tipo === 'remarcacao')).toHaveLength(1);
      await cancelarTodos(c.ctxEquipe, { reservaId: id }, AGORA, { enfileirar: async () => ({ criado: true as const, id: 'job' }) });
    }
  });
});

describe('pessoa', () => {
  it('anonimizada depois da conferência: o envio é inválido, e a remarcação antiga não guarda dado dela', async () => {
    const c = await criarCenario();
    const { id } = await criarComItens(c, [{ hora: '10:00' }]);
    const p = await db().cliente.findUniqueOrThrow({ where: { id: (await reservaDe(id)).clienteId } });
    expect((await enviar(c, id, camposDe(await abrir(c, id, { data: chave(D3), h0: valor(c.ana, '15:00', D3) })))).tela).toBe('sucesso');
    const campos = camposDe(await abrir(c, id, { data: chave(D3), h0: valor(c.ana, '16:00', D3) }));
    await anonimizarCliente(c.ctxEquipe, { clienteId: p.id }, AGORA);
    expect((await db().cliente.findUniqueOrThrow({ where: { id: p.id } })).anonimizadaEm).not.toBeNull();
    const antes = await retrato(c);
    expect(await enviar(c, id, campos)).toEqual(INVALIDO);
    expect(await abrir(c, id)).toEqual(INVALIDO);
    expect(await retrato(c)).toBe(antes);
    const linhas = JSON.stringify(await linhasDe(id));
    expect(linhas).not.toContain(p.nome!);
    expect(linhas).not.toContain(p.telefoneE164!.slice(3));
  });

  it('o HTML e a visão de toda tela com reserva não têm nome, telefone nem e-mail da pessoa, e nenhum GET escreve', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: AGORA });
    const c = await criarCenario();
    const { id, itens: [, b] } = await criarComItens(c, [{ hora: '10:00' }, { hora: '11:00', servicoId: c.B }]);
    const cliente = await db().cliente.update({ where: { id: (await reservaDe(id)).clienteId }, data: { nome: 'Zuleika Confidencial' } });
    const a = await acessoDe(c, id);
    const antes = await retrato(c);
    const h0 = valor(c.bia, '15:00', D3);
    const h1 = valor(c.ana, '16:00', D3);
    const consultas = [{}, { data: chave(D3) }, { data: chave(D3), h0 }, { data: chave(D3), h0, h1 }, { data: chave(D3), h0, h1, alterar: '0' }, { data: chave(D3), f: c.bia }, { data: chave(D3), enviado: '1' }];
    const conferir = async (nome: string) => {
      for (const q of consultas as Record<string, string>[]) {
        const html = renderToStaticMarkup(await PaginaRemarcar({ params: Promise.resolve(a), searchParams: Promise.resolve(q) }));
        const visao = JSON.stringify(await abrir(c, id, q));
        for (const texto of [html, visao]) {
          for (const p of ['Zuleika', 'Confidencial', cliente.telefoneE164!.slice(3), cliente.id, cliente.telefoneE164!.slice(-8)]) expect(texto, `${nome} ${JSON.stringify(q)}`).not.toContain(p);
        }
        expect(html).toContain('Seu agendamento');
      }
    };
    await conferir('alterável');
    expect(await retrato(c)).toBe(antes);
    await forcarStatus(id, b, 'concluido');
    const parcial = await retrato(c);
    await conferir('só consulta');
    expect(await retrato(c)).toBe(parcial);
  });
});
