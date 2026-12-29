import { randomUUID } from 'node:crypto';

import type pg from 'pg';

import { obterPrisma } from '@/server/repos/db';
import { criarTenantContext } from '@/server/tenant/context';
import type { TenantContext } from '@/server/tenant/context';

import { hashDaSenhaDeTeste } from '../../support/factories';
import { emailNovo, slugNovo, telefoneNovo } from '../../support/sql';

// Apoio dos testes da tela inicial (D-054). Não é arquivo de teste.

export type SalaoNovo = { salaoId: string; slug: string; nome: string; usuarioId: string; ctx: TenantContext };

/** Como sai do cadastro (D-011): só salão, slug e gestor; sem profissional, serviço, jornada nem assinatura. */
export async function criarSalaoNovo(o: { nome?: string; fuso?: string } = {}): Promise<SalaoNovo> {
  const db = obterPrisma();
  const slug = slugNovo();
  const nome = o.nome ?? `Salão ${slug}`;
  const { id: salaoId } = await db.salao.create({ data: { nome, ...(o.fuso ? { fuso: o.fuso } : {}) }, select: { id: true } });
  await db.salaoSlug.create({ data: { slug, salaoId, atual: true } });
  const { id: usuarioId } = await db.usuario.create({
    data: { salaoId, papel: 'gestor', email: emailNovo(), nome: 'Helena', senhaHash: await hashDaSenhaDeTeste(), emailConfirmadoEm: new Date() },
    select: { id: true },
  });
  return { salaoId, slug, nome, usuarioId, ctx: criarTenantContext({ usuarioId, papel: 'gestor', salaoId, profissionalId: null }) };
}

export const criarProfissional = async (salaoId: string, nome: string, ativo = true): Promise<string> =>
  (await obterPrisma().profissional.create({ data: { salaoId, nome, ativo }, select: { id: true } })).id;

export async function criarServico(salaoId: string, nome: string, profissionais: string[], ativo = true): Promise<string> {
  const db = obterPrisma();
  const { id } = await db.servico.create({ data: { salaoId, nome, precoCentavos: 5000, duracaoMin: 30, ativo }, select: { id: true } });
  await db.servicoProfissional.createMany({ data: profissionais.map((profissionalId) => ({ salaoId, servicoId: id, profissionalId })) });
  return id;
}

/** Perfil completo e uma foto: nenhum recomendado de cadastro pendente (o funcionamento é à parte). */
export async function completarPerfil(salaoId: string): Promise<void> {
  const db = obterPrisma();
  await db.salao.update({
    where: { id: salaoId },
    data: {
      descricao: 'Um salão.',
      enderecoLogradouro: 'Rua A',
      enderecoNumero: '10',
      enderecoBairro: 'Centro',
      enderecoCidade: 'São Paulo',
      enderecoUf: 'SP',
      enderecoCep: '01304001',
      whatsappE164: '+5511987654321',
    },
  });
  await db.salaoFoto.create({
    data: { salaoId, chave: `fotos/${randomUUID()}.webp`, alt: 'Recepção', posicao: 1, largura: 800, altura: 600, bytes: 1000, envio: randomUUID() },
  });
}

/** `n` atendimentos cancelados ou de outro status, de 1 min, um por reserva, a partir de `inicio`. */
export async function semearAtendimentos(
  c: pg.Client,
  d: { salaoId: string; profissionalId: string; servicoId: string; inicio: Date; n: number; status?: 'confirmado' | 'concluido' },
): Promise<void> {
  const { rows } = await c.query<{ id: string }>(
    'INSERT INTO cliente (salao_id, nome, telefone_e164) VALUES ($1, $2, $3) RETURNING id::text AS id',
    [d.salaoId, 'Cliente em massa', telefoneNovo()],
  );
  await c.query(
    `WITH d AS (SELECT gen_random_uuid() AS id, $4::timestamptz + g * interval '1 minute' AS t FROM generate_series(0, $6::int - 1) g),
     r AS (INSERT INTO reserva (id, salao_id, cliente_id, inicio, fim, status, origem)
           SELECT id, $1::uuid, $3::uuid, t, t + interval '1 minute', $7::status_reserva, 'equipe' FROM d)
     INSERT INTO reserva_item (salao_id, reserva_id, servico_id, profissional_id, ordem, preco_centavos, duracao_min, inicio, fim, ocupado_ate, status)
     SELECT $1::uuid, id, $5::uuid, $2::uuid, 0, 100, 1, t, t + interval '1 minute', t + interval '1 minute', $7::status_reserva FROM d`,
    [d.salaoId, d.profissionalId, rows[0].id, d.inicio, d.servicoId, d.n, d.status ?? 'confirmado'],
  );
}
