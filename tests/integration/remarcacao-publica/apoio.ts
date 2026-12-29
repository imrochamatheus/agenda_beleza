import { segredoDeAvaliacao } from '@/server/avaliacoes/config';
import { abrirRemarcacao, enviarRemarcacao } from '@/server/remarcacao-publica/servico';
import type { DependenciasRemarcacao } from '@/server/remarcacao-publica/servico';
import { gerarTokenRemarcacao } from '@/server/remarcacao-publica/token';
import type { TelaDe, VisaoRemarcacao } from '@/server/remarcacao-publica/tipos';

import { AGORA, db, DIA, filaEspia, sp } from '../reservas/alteracao/apoio';
import type { Cenario } from '../reservas/alteracao/apoio';

// Apoio da página e do envio da remarcação pelo link (D-058 T-6): serviço chamado direto, relógio injetado.

export type Data = { ano: number; mes: number; dia: number };
export const chave = (d: Data = DIA) => `${d.ano}-${String(d.mes).padStart(2, '0')}-${String(d.dia).padStart(2, '0')}`;
export const livre = async () => ({ permitido: true as const });

export async function acessoDe(c: Cenario, reservaId: string): Promise<{ slug: string; token: string }> {
  const { slug } = await db().salaoSlug.findFirstOrThrow({ where: { salaoId: c.s.salaoId, atual: true } });
  return { slug, token: gerarTokenRemarcacao(segredoDeAvaliacao(), c.s.salaoId, reservaId) };
}

export type Params = Record<string, string>;
export async function abrir(c: Cenario, reservaId: string, params: Params = {}, agora: Date = AGORA, deps: DependenciasRemarcacao = {}) {
  return (await abrirRemarcacao({ ...(await acessoDe(c, reservaId)), params, ip: 'teste' }, agora, { limitar: livre, ...deps })).visao;
}
export async function enviar(c: Cenario, reservaId: string, params: Params, agora: Date = AGORA, deps: DependenciasRemarcacao = {}) {
  return enviarRemarcacao({ ...(await acessoDe(c, reservaId)), params, ip: 'teste' }, agora, { limitar: livre, enfileirar: filaEspia().enfileirar, ...deps });
}

export const valor = (prof: string, hora: string, data: Data = DIA) => `${prof}_${sp(data, hora).toISOString()}`;
/** Campos do envio a partir da conferência, como o formulário os monta. */
export function camposDe(v: VisaoRemarcacao): Params {
  const { envio } = como(v, 'conferencia');
  return Object.assign({ revisao: String(envio.revisao) }, ...envio.itens.map((i, k) => ({ [`i${k}`]: i.itemId, [`h${k}`]: i.valor })));
}
export function como<T extends VisaoRemarcacao['tela']>(v: VisaoRemarcacao, tela: T): TelaDe<T> {
  if (v.tela !== tela) throw new Error(`esperada ${tela}, veio ${v.tela}`);
  return v as TelaDe<T>;
}
