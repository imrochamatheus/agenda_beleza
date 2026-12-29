import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { consultaOcupacoes } from '@/server/repos/disponibilidade';
import { consultarDisponibilidadePorServico, horarioOferecido } from '@/server/disponibilidade/servico';

import { instalarContadorDeComandos } from '../../support/reservas';
import { conectar } from '../../support/sql';
import { AGORA, criarCenario, criarComItens, db, DIA, sp } from '../reservas/alteracao/apoio';
import type { Cenario } from '../reservas/alteracao/apoio';

// D-058 T-2: `ignorarReservaId` e `duracaoMinPorServico` (RN-11, RN-12; CA-9, CA-10) sem mudar o resultado,
// o SQL nem o número de instruções dos chamadores atuais.

const PERIODO = { de: new Date('2026-12-01T03:00:00Z'), ate: new Date('2026-12-02T03:00:00Z') };
const S = '11111111-1111-4111-8111-111111111111';
const P = '22222222-2222-4222-8222-222222222222';
const R = '33333333-3333-4333-8333-333333333333';

// Texto congelado da consulta padrão (D-050): qualquer mudança aqui é mudança de contrato com o índice.
const SQL_PADRAO = `
    SELECT x.pid::text AS profissional_id, o.inicio, o.ocupado_ate
      FROM unnest(?::uuid[]) AS x(pid)
      CROSS JOIN LATERAL (
        SELECT i.id, i.inicio, i.ocupado_ate
          FROM reserva_item i
         WHERE i.profissional_id = x.pid
           AND i.salao_id = ?::uuid
           AND i.status IN ('confirmado', 'concluido', 'nao_compareceu')
           AND tstzrange(i.inicio, i.ocupado_ate, '[)') && tstzrange(?::timestamptz, ?::timestamptz, '[)')
      ) o
     ORDER BY x.pid, o.inicio, o.id`;

let c: pg.Client;
let cen: Cenario;
beforeAll(async () => {
  c = await conectar();
  cen = await criarCenario();
});
afterAll(async () => {
  await c.end();
});

async function horarios(cen: Cenario, servicoId: string, extra: object = {}) {
  const r = await consultarDisponibilidadePorServico(cen.ctxSistema, { servicoIds: [servicoId], de: DIA, ate: DIA, agora: AGORA, ...extra });
  if (r.resultado !== 'ok') throw new Error(r.resultado);
  return { d: r.servicos[0], tem: (hora: string, prof = cen.ana) => horarioOferecido(r.servicos[0], prof, sp(DIA, hora)) };
}

describe('consultaOcupacoes com ajuste (D-058)', () => {
  it('sem ajuste, o SQL e os valores são os congelados; com ele, só entra o filtro da reserva', () => {
    const padrao = consultaOcupacoes(S, [P], PERIODO);
    expect(padrao.sql).toBe(SQL_PADRAO);
    expect(padrao.values).toEqual([[P], S, PERIODO.de, PERIODO.ate]);
    const com = consultaOcupacoes(S, [P], PERIODO, R);
    expect(com.sql).toBe(SQL_PADRAO.replace("?::timestamptz, '[)')\n      ) o", "?::timestamptz, '[)') AND i.reserva_id <> ?::uuid\n      ) o"));
    expect(com.values).toEqual([[P], S, PERIODO.de, PERIODO.ate, R]);
  });

  it('o plano com o filtro continua usando reserva_item_sem_sobreposicao, custom e genérico', async () => {
    const carga = await criarCenario();
    await c.query(
      `WITH cl AS (INSERT INTO cliente (salao_id, nome, telefone_e164) VALUES ($1::uuid, 'Carga', '+5511900000001') RETURNING id),
            r AS (INSERT INTO reserva (salao_id, cliente_id, inicio, fim, status, origem)
                  SELECT $1::uuid, cl.id, t, t + interval '30 minutes', 'confirmado', 'equipe'
                    FROM cl, generate_series('2027-01-01Z'::timestamptz, '2027-12-31Z'::timestamptz, interval '1 hour') t RETURNING id, inicio, fim)
       INSERT INTO reserva_item (salao_id, reserva_id, servico_id, profissional_id, ordem, preco_centavos, duracao_min, inicio, fim, ocupado_ate, status)
       SELECT $1::uuid, r.id, $2::uuid, $3::uuid, 0, 5000, 30, r.inicio, r.fim, r.fim, 'confirmado' FROM r`,
      [carga.s.salaoId, carga.A, carga.ana],
    );
    await c.query('ANALYZE reserva_item');
    const q = consultaOcupacoes(carga.s.salaoId, [carga.ana], { de: new Date('2027-06-01Z'), ate: new Date('2027-06-02Z') }, R);
    for (const modo of ['force_custom_plan', 'force_generic_plan']) {
      await c.query('BEGIN');
      await c.query(`SET LOCAL plan_cache_mode = ${modo}`);
      const { rows } = await c.query<{ 'QUERY PLAN': string }>(`EXPLAIN ${q.text}`, q.values as unknown[]);
      await c.query('ROLLBACK');
      const plano = rows.map((l) => l['QUERY PLAN']).join('\n');
      expect(plano).toContain('reserva_item_sem_sobreposicao');
      expect(plano).not.toMatch(/Seq Scan on reserva_item/);
    }
  });
});

describe('disponibilidade com ajuste (D-058)', () => {
  it('CA-9: a própria reserva não ocupa; outra reserva ainda ocupa', async () => {
    const { id } = await criarComItens(cen, [{ hora: '09:00', servicoId: cen.B }]);
    await criarComItens(cen, [{ hora: '11:00' }]);
    expect((await horarios(cen, cen.B)).tem('09:30')).toBe(false);
    const { tem } = await horarios(cen, cen.B, { ignorarReservaId: id });
    expect(tem('09:30')).toBe(true);
    expect(tem('10:45')).toBe(false);
  });

  it('CA-10: a duração gravada no item manda no cálculo, nos escolhidos e no DTO', async () => {
    const c = await criarCenario({ jornada: [['09:00', '11:00']], servicoA: { precoCentavos: 15000, duracaoMin: 90 } });
    const cadastro = await horarios(c, c.A);
    expect([cadastro.tem('09:30'), cadastro.tem('10:00')]).toEqual([true, false]);
    const ajustado = await horarios(c, c.A, { duracaoMinPorServico: { [c.A]: 60 } });
    expect([ajustado.tem('10:00'), ajustado.tem('10:15'), ajustado.d.duracaoMin]).toEqual([true, false, 60]);
    const r = await consultarDisponibilidadePorServico(c.ctxSistema, {
      servicoIds: [c.A, c.C],
      de: DIA,
      ate: DIA,
      agora: AGORA,
      calcular: [c.C],
      escolhidos: [{ servicoId: c.A, profissionalId: c.ana, inicio: sp(DIA, '09:00') }],
      duracaoMinPorServico: { [c.A]: 60 },
    });
    expect(r.resultado === 'ok' && horarioOferecido(r.servicos[0], c.ana, sp(DIA, '10:00'))).toBe(true);
    expect(await db().servico.findUniqueOrThrow({ where: { id: c.A } })).toMatchObject({ duracaoMin: 90 });
  });

  it('ajuste inválido → calculo_invalido; continuam 6 instruções SQL', async () => {
    const base = { servicoIds: [cen.A], de: DIA, ate: DIA, agora: AGORA };
    expect(await consultarDisponibilidadePorServico(cen.ctxSistema, { ...base, ignorarReservaId: 'x' })).toEqual({ resultado: 'entrada_invalida', motivo: 'calculo_invalido' });
    const contador = instalarContadorDeComandos();
    try {
      await consultarDisponibilidadePorServico(cen.ctxSistema, { ...base, ignorarReservaId: R, duracaoMinPorServico: { [cen.A]: 60 } });
      expect(contador.contar()).toBe(6);
    } finally {
      await contador.encerrar();
    }
  });
});
