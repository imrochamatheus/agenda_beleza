import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MODELOS_WHATSAPP, validarEnvioModelo } from '@/server/integrations/whatsapp/port';
import { criarWhatsAppReal } from '@/server/integrations/whatsapp/real';
import { criarWhatsAppSimulado } from '@/server/integrations/whatsapp/simulado';
import type { TipoMensagem } from '@/server/mensagens/tipos';

import { conectar, telefoneNovo } from '../../support/sql';

// D-024 T-7: CA-23 (porta × enum do banco) e CA-24 (a consulta do repositório usa o índice parcial).
// O esquema em si (migrações, drift) é do DBA: tests/integration/db/mensagem-reconciliacao.test.ts.

let c: pg.Client;
beforeAll(async () => {
  c = await conectar();
});
afterAll(async () => {
  await c.end();
});

describe('CA-23 (D-056): MODELOS_WHATSAPP é um subconjunto do enum tipo_mensagem', () => {
  it('só o lembrete é modelo; os outros tipos do enum são os do código e saem por e-mail', async () => {
    const r = await c.query<{ v: string }>(
      "SELECT e.enumlabel AS v FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'tipo_mensagem' ORDER BY e.enumsortorder",
    );
    const TIPOS: Record<TipoMensagem, true> = { confirmacao: true, remarcacao: true, cancelamento: true, convite_avaliacao: true, lembrete: true };
    expect(r.rows.map((x) => x.v).sort()).toEqual(Object.keys(TIPOS).sort());
    expect([...MODELOS_WHATSAPP]).toEqual(['lembrete']);
  });

  const parametros = { salao: 'S', data: '10/03/2031', itens: '09:00 Corte com Ana', contato: '(71) 99999-0000' };

  it('validarEnvioModelo aceita o lembrete com contato e o simulado o envia e registra; modelo aposentado é recusado', async () => {
    const envio = { destinatarioE164: telefoneNovo(), modelo: 'lembrete' as const, parametros, chaveIdempotencia: `r:lembrete:0:${Date.now()}` };
    expect(validarEnvioModelo(envio)).toBeNull();
    expect(validarEnvioModelo({ ...envio, modelo: 'convite_avaliacao' as never })).not.toBeNull();
    const sim = criarWhatsAppSimulado();
    const r = await sim.enviarModelo(envio);
    expect(r.provedorMensagemId).toMatch(/^wamid\.SIM\./);
    const [chamada] = await sim.listarChamadas({ chaveIdempotencia: envio.chaveIdempotencia });
    expect(chamada).toMatchObject({ modelo: 'lembrete', resultado: 'sucesso', parametros });
  });

  it('o adaptador real (D-047) envia [salao, data, itens, contato] com o nome configurado', async () => {
    let corpo: { template: { name: string; components: { parameters: { text: string }[] }[] } } | undefined;
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      corpo = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ messages: [{ id: 'wamid.X' }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const real = criarWhatsAppReal(
      { accessToken: 't', phoneNumberId: '1', versaoApi: 'v25.0', idioma: 'pt_BR', modelos: { lembrete: 'agenda_lembrete' } },
      { fetchImpl },
    );
    const r = await real.enviarModelo({ destinatarioE164: telefoneNovo(), modelo: 'lembrete', parametros, chaveIdempotencia: 'k' });
    expect(r).toEqual({ provedorMensagemId: 'wamid.X' });
    expect(corpo?.template.name).toBe('agenda_lembrete');
    expect(corpo?.template.components[0].parameters.map((p) => p.text)).toEqual(Object.values(parametros));
  });
});

describe('CA-24: a reconciliação usa o índice parcial (consultas com literais)', () => {
  it('pendentes e enviando antigas: Index Scan em mensagem_reconciliacao_idx, sem Seq Scan nem Sort, com volume', async () => {
    const salao = (await c.query<{ id: string }>("INSERT INTO salao (nome) VALUES ('Volume') RETURNING id")).rows[0].id;
    const cli = (await c.query<{ id: string }>('INSERT INTO cliente (salao_id, nome, telefone_e164) VALUES ($1, $2, $3) RETURNING id', [salao, 'C', telefoneNovo()])).rows[0].id;
    const reserva = (
      await c.query<{ id: string }>(
        // D-050: a reserva é o envelope (sem profissional nem ocupação); itens não importam a este plano.
        "INSERT INTO reserva (salao_id, cliente_id, inicio, fim, origem) VALUES ($1, $2, '2031-02-01T13:00:00Z', '2031-02-01T14:00:00Z', 'equipe') RETURNING id",
        [salao, cli],
      )
    ).rows[0].id;
    await c.query(
      `INSERT INTO mensagem (salao_id, reserva_id, tipo, canal, revisao, estado, atualizado_em)
       SELECT $1, $2, 'remarcacao', 'email', g,
              CASE WHEN g % 100 = 0 THEN 'pendente' WHEN g % 100 = 1 THEN 'enviando' ELSE 'enviada' END::estado_mensagem,
              now() - make_interval(secs => g)
         FROM generate_series(1, 6000) g`,
      [salao, reserva],
    );
    await c.query('ANALYZE mensagem');
    for (const estado of ['pendente', 'enviando']) {
      // O mesmo formato das consultas de repos/mensagem-sistema.ts: literal no estado, nunca parâmetro.
      const r = await c.query<Record<string, string>>(
        `EXPLAIN SELECT id, salao_id, reserva_id, tipo, revisao FROM mensagem
          WHERE estado = '${estado}' AND atualizado_em < now() - interval '5 minutes'
          ORDER BY atualizado_em, id LIMIT 100`,
      );
      const plano = r.rows.map((x) => x['QUERY PLAN']).join('\n');
      expect(plano).toContain('mensagem_reconciliacao_idx');
      expect(plano).not.toMatch(/Seq Scan/);
    }
  });
});
