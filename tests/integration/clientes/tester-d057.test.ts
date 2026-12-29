import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { lerFormulario } from '@/app/(publico)/[slug]/formulario';
import { anonimizarCliente } from '@/server/clientes/anonimizar';
import { reservarPelaPagina } from '@/server/reserva-publica/servico';
import { criarReserva } from '@/server/reservas/criar-reserva';
import type { EntradaCriarReserva } from '@/server/reservas/tipos';

import { AGORA, criarCenarioReserva, enfileirar, entradaPublica } from '../../support/reserva-publica';
import { contarLinhas, entradaReserva } from '../../support/reservas';
import { conectar, telefoneNovo } from '../../support/sql';

// D-057, validação independente do tester: POST adulterado, limite exato de 254 e corrida exclusão × reserva.

let c: pg.Client;
beforeAll(async () => {
  c = await conectar();
});
beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterAll(async () => {
  vi.restoreAllMocks();
  await c.end();
});

describe('CA-2: POST adulterado não contorna o e-mail obrigatório', () => {
  it.each<[string, (string | File)[]]>([
    ['campo ausente', []],
    ['arquivo no lugar do texto', [new File(['a@x.com'], 'a@x.com')]],
    ['vazio primeiro e válido depois', ['', 'a@x.com']],
    ['só espaços e quebras', [' \t\r\n\u00a0']],
    ['cabeçalho injetado', ['a@x.com\r\nBcc: b@x.com']],
    ['caractere nulo', ['a\u0000@x.com']],
  ])('%s', async (_caso, valores) => {
    const cen = await criarCenarioReserva();
    const fd = new FormData();
    for (const v of valores) fd.append('email', v);
    const { entrada } = lerFormulario(fd, '203.0.113.9');
    const antes = await contarLinhas(cen.s.salaoId);
    const r = await reservarPelaPagina(entradaPublica(cen, { email: entrada.email }), AGORA, { enfileirar });
    expect(r.resultado === 'invalido' && Object.keys(r.erros)).toEqual(['email']);
    expect(await contarLinhas(cen.s.salaoId)).toEqual(antes);
  });

  it('contexto de sistema chamado direto, sem a chave ou com e-mail que não é texto: recusa', async () => {
    const cen = await criarCenarioReserva();
    for (const email of [undefined, null, 0, {}, ['a@x.com']]) {
      const e = entradaReserva(cen, { cliente: { nome: 'Maria', telefone: telefoneNovo(), email } }) as EntradaCriarReserva;
      expect(await criarReserva(cen.ctxSistema, e)).toMatchObject({ resultado: 'invalido', erros: { email: expect.any(String) } });
    }
  });
});

it('limite exato: 254 caracteres são gravados pela página (sem erro de CHECK) e 255 são recusados', async () => {
  const cen = await criarCenarioReserva();
  const telefone = telefoneNovo();
  const de = (n: number) => `${'A'.repeat(n - 6)}@X.com`;
  expect(await reservarPelaPagina(entradaPublica(cen, { telefone, email: de(255) }), AGORA, { enfileirar })).toMatchObject({ resultado: 'invalido' });
  expect(await reservarPelaPagina(entradaPublica(cen, { telefone, email: de(254) }), AGORA, { enfileirar })).toMatchObject({ resultado: 'confirmada' });
  const { rows } = await c.query('SELECT email FROM cliente WHERE salao_id = $1 AND telefone_e164 = $2', [cen.s.salaoId, telefone]);
  expect(rows).toEqual([{ email: de(254).toLowerCase() }]);
});

it('equipe sem a chave de e-mail (formulário aberto antes do deploy): reserva e mantém o guardado', async () => {
  const cen = await criarCenarioReserva();
  const { ativaId, telefoneAtiva } = cen.s.clientes;
  await c.query("UPDATE cliente SET email = 'fica@x.com' WHERE id = $1", [ativaId]);
  const e = entradaReserva(cen, { cliente: { nome: 'Nome Novo', telefone: telefoneAtiva, email: undefined } });
  expect(await criarReserva(cen.ctxEquipe, e)).toMatchObject({ resultado: 'criada' });
  expect((await c.query('SELECT nome, email FROM cliente WHERE id = $1', [ativaId])).rows).toEqual([{ nome: 'Nome Novo', email: 'fica@x.com' }]);
});

it('corrida exclusão × reserva pública com e-mail ×10: ninguém falha e nenhuma anonimizada fica com e-mail', async () => {
  for (let i = 0; i < 10; i += 1) {
    const cen = await criarCenarioReserva();
    const { ativaId, telefoneAtiva: telefone } = cen.s.clientes;
    const [reserva, exclusao] = await Promise.all([
      reservarPelaPagina(entradaPublica(cen, { telefone, email: 'corrida@x.com' }), AGORA, { enfileirar }),
      anonimizarCliente(cen.ctxEquipe, { clienteId: ativaId }, AGORA),
    ]);
    expect([reserva.resultado, exclusao.resultado]).toEqual(['confirmada', 'anonimizada']);
    const { rows } = await c.query('SELECT id, nome, telefone_e164, email FROM cliente WHERE salao_id = $1 AND (id = $2 OR telefone_e164 = $3)', [cen.s.salaoId, ativaId, telefone]);
    expect(rows.find((x) => x.id === ativaId)).toEqual({ id: ativaId, nome: null, telefone_e164: null, email: null });
    for (const x of rows.filter((y) => y.id !== ativaId)) expect(x).toMatchObject({ telefone_e164: telefone, email: 'corrida@x.com' });
  }
}, 60_000);
