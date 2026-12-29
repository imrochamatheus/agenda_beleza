// Visita futura e link de remarcação (D-058) para o E2E com banco: a visita é gravada por SQL na base `_e2e` e o
// link sai do mesmo gerador da aplicação, com o segredo público do E2E.
import { gerarLinkRemarcacao } from '@/server/remarcacao-publica/link';
import { contextoDeSistema } from '@/server/tenant/context';
import { instanteDeHoraLocal } from '@/server/tempo/fuso';

import { origemE2E, SEGREDO_E2E, urlDoBancoE2E } from './ambiente';
import { comBanco, telefoneUnico } from './fixtures';

export type ItemDaVisita = { servico: string; profissional: string; hora: string };
export type VisitaDoTeste = { salaoId: string; reservaId: string; e164: string; caminho: string };

/** Instante UTC de `hora` (HH:MM) no dia `data` (AAAA-MM-DD), no fuso dos salões do E2E. */
export function instante(data: string, hora: string): Date {
  const [ano, mes, d] = data.split('-').map(Number);
  const [h, m] = hora.split(':').map(Number);
  return instanteDeHoraLocal({ ano, mes, dia: d }, h * 60 + m, 'America/Sao_Paulo');
}

/** Cria uma visita `confirmado` de uma cliente nova, com os itens no dia `data`, e devolve o caminho do link. */
export async function criarVisitaComLink(slug: string, data: string, itens: readonly ItemDaVisita[]): Promise<VisitaDoTeste> {
  const { e164 } = telefoneUnico();
  const { salaoId, reservaId } = await comBanco(async (c) => {
    await c.query('BEGIN');
    const salao = (await c.query('SELECT salao_id AS id FROM salao_slug WHERE slug = $1', [slug])).rows[0].id as string;
    const cliente = (
      await c.query(`INSERT INTO cliente (salao_id, nome, telefone_e164) VALUES ($1, 'Cliente do Link', $2) RETURNING id`, [salao, e164])
    ).rows[0].id;
    const linhas = [];
    for (const i of itens) {
      const v = (
        await c.query(
          `SELECT v.id, v.duracao_min, v.preco_centavos, p.id AS profissional_id
             FROM servico v JOIN profissional p ON p.salao_id = v.salao_id AND p.nome = $3
            WHERE v.salao_id = $1 AND v.nome = $2`,
          [salao, i.servico, i.profissional],
        )
      ).rows[0];
      const inicio = instante(data, i.hora);
      linhas.push({ ...v, inicio, fim: new Date(inicio.getTime() + v.duracao_min * 60_000) });
    }
    const inicio = new Date(Math.min(...linhas.map((l) => l.inicio.getTime())));
    const fim = new Date(Math.max(...linhas.map((l) => l.fim.getTime())));
    const reserva = (
      await c.query(
        `INSERT INTO reserva (salao_id, cliente_id, inicio, fim, status, origem)
         VALUES ($1, $2, $3, $4, 'confirmado', 'equipe') RETURNING id`,
        [salao, cliente, inicio, fim],
      )
    ).rows[0].id as string;
    for (const [ordem, l] of linhas.entries()) {
      await c.query(
        `INSERT INTO reserva_item (salao_id, reserva_id, servico_id, profissional_id, ordem, inicio, fim, ocupado_ate,
                                   status, preco_centavos, duracao_min)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7, 'confirmado', $8, $9)`,
        [salao, reserva, l.id, l.profissional_id, ordem, l.inicio, l.fim, l.preco_centavos, l.duracao_min],
      );
    }
    await c.query('COMMIT');
    return { salaoId: salao, reservaId: reserva };
  });
  // O repositório lê DATABASE_URL na chamada: aponta para a base do E2E neste processo de teste.
  process.env.DATABASE_URL = urlDoBancoE2E(process.env);
  const url = await gerarLinkRemarcacao(contextoDeSistema(salaoId, 'e2e'), reservaId, {
    segredo: () => SEGREDO_E2E,
    appUrl: () => origemE2E(),
  });
  if (url === null) throw new Error('fixture: a visita não gerou link');
  return { salaoId, reservaId, e164, caminho: new URL(url).pathname };
}

/** Suspende (ou reativa) o salão, como o super admin faz. */
export async function suspender(salaoId: string, sim: boolean): Promise<void> {
  await comBanco((c) => c.query('UPDATE salao SET suspenso_manual_em = CASE WHEN $2 THEN now() END WHERE id = $1', [salaoId, sim]));
}

/** Quantas remarcações pelo link a visita tem gravadas. */
export async function remarcacoesDaVisita(reservaId: string): Promise<number> {
  return comBanco(async (c) => {
    const r = await c.query('SELECT count(*)::int AS n FROM reserva_remarcacao_cliente WHERE reserva_id = $1', [reservaId]);
    return r.rows[0].n as number;
  });
}
