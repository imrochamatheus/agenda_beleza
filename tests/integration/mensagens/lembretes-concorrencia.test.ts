import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { chamadasDaChave, lerMensagem } from '../../support/mensagens';
import { esperarTrava } from '../../support/reservas';
import { conectar } from '../../support/sql';

import { criarPipeline, esperarMensagem } from './apoio';
import type { Pipeline } from './apoio';
import { A, antes, cenarioParaLembrar, DIA_MS, enviarEm, inicioNovo, lembretesDe, varrer } from './apoio-lembretes';

// D-056 CA-26 e §3.4: varreduras simultâneas e corridas com anonimização e remarcação, determinísticas por
// pg_stat_activity. Estabilidade ×10 no comando documentado (README).

const INICIO = new Date('2036-05-10T13:00:00Z');
let p: Pipeline;
let c: pg.Client;
beforeAll(async () => {
  p = await criarPipeline({ agora: () => antes(INICIO, A) });
  c = await conectar();
}, 60_000);
afterAll(async () => {
  await p?.encerrar();
  await c?.end();
});

describe('CA-26: varreduras simultâneas', () => {
  it('10 varreduras de 12 reservas: uma linha e um envio por reserva, sem 23505 nem impasse', async () => {
    const s = await Promise.all(Array.from({ length: 12 }, () => cenarioParaLembrar({ inicio: INICIO })));
    const rs = await Promise.all(Array.from({ length: 10 }, () => varrer(antes(INICIO, A), { enfileirar: p.enfileirar })));
    expect(rs.map((r) => r.falhas)).toEqual(Array(10).fill(0));
    expect(rs.reduce((n, r) => n + r.registradas, 0)).toBe(12);
    for (const x of s) {
      const linhas = await lembretesDe(x.reservaId);
      expect(linhas).toHaveLength(1);
      await esperarMensagem(linhas[0].id, 'enviada');
      expect(await chamadasDaChave(`${x.reservaId}:lembrete:0`)).toHaveLength(1);
    }
  }, 60_000);
});

describe('corridas determinísticas (§3.4)', () => {
  it('anonimização em andamento: o registro espera a cliente e nasce cancelada_anonimizacao', async () => {
    const inicio = inicioNovo();
    const s = await cenarioParaLembrar({ inicio });
    const outra = await conectar();
    try {
      await outra.query('BEGIN');
      await outra.query('SELECT 1 FROM cliente WHERE id = $1 FOR UPDATE', [s.clienteId]);
      await outra.query('UPDATE cliente SET nome = NULL, telefone_e164 = NULL, email = NULL, anonimizada_em = now() WHERE id = $1', [s.clienteId]);
      const varredura = varrer(antes(inicio, A));
      await esperarTrava(c, 'AS status, s.fuso, c.anonimizada_em');
      await outra.query('COMMIT');
      expect(await varredura).toMatchObject({ registradas: 1, falhas: 0 });
    } finally {
      await outra.end();
    }
    expect((await lembretesDe(s.reservaId)).map((m) => [m.estado, m.destinatarioE164])).toEqual([['cancelada_anonimizacao', null]]);
  });

  it('remarcação em andamento: grava a revisão antiga, o envio a encerra e a data nova tem o seu lembrete', async () => {
    const inicio = inicioNovo();
    const novo = new Date(inicio.getTime() + 3 * DIA_MS);
    const s = await cenarioParaLembrar({ inicio, servicos: ['Corte'] });
    const outra = await conectar();
    const agora = antes(inicio, A);
    try {
      await outra.query('BEGIN');
      await outra.query('SELECT 1 FROM reserva WHERE id = $1 FOR UPDATE', [s.reservaId]);
      const varredura = varrer(agora);
      await esperarTrava(c, 'INSERT INTO mensagem');
      await outra.query("UPDATE reserva SET inicio = $2::timestamptz, fim = $2::timestamptz + interval '30 minutes', revisao = 1 WHERE id = $1", [s.reservaId, novo]);
      await outra.query(
        "UPDATE reserva_item SET inicio = $2::timestamptz, fim = $2::timestamptz + interval '30 minutes', ocupado_ate = $2::timestamptz + interval '30 minutes', revisao = 1, atualizado_em = $3 WHERE reserva_id = $1",
        [s.reservaId, novo, agora],
      );
      await outra.query('COMMIT');
      expect(await varredura).toMatchObject({ registradas: 1, falhas: 0 });
    } finally {
      await outra.end();
    }
    const [velho] = await lembretesDe(s.reservaId);
    expect(velho).toMatchObject({ revisao: 0, estado: 'pendente' });
    await enviarEm(velho.id, agora);
    expect(await lerMensagem(velho.id)).toMatchObject({ estado: 'substituida', erroCodigo: 'obsoleta' });
    await varrer(antes(novo, A));
    expect((await lembretesDe(s.reservaId)).map((m) => [m.revisao, m.estado])).toEqual([[0, 'substituida'], [1, 'pendente']]);
  });
});
