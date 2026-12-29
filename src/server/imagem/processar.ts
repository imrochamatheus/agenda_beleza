// Reprocessamento da imagem (D-021 §3.3; RN-6, RN-7). `sharp` só é importado nesta pasta (lint).
import sharp from 'sharp';

import type { TipoImagem } from './detectar';
import { criarSemaforo } from './semaforo';

export const MAIOR_LADO = 1600;
export const QUALIDADE_WEBP = 82;
export const LIMITE_PIXELS = 50_000_000;
/** A-7: decodificações simultâneas por processo. */
export const MAX_SIMULTANEAS = 2;

export type ImagemProcessada = { bytes: Uint8Array; largura: number; altura: number };
export type ResultadoProcessamento = { ok: true; imagem: ImagemProcessada } | { ok: false; erro: 'ilegivel' | 'resolucao' };

sharp.cache(false);

// A-7: 50 MP decodificados ocupam centenas de MB.
const semaforo = criarSemaforo(MAX_SIMULTANEAS);

/** Quantas decodificações estão em andamento (testes). */
export const decodificacoesAtivas = (): number => semaforo.ativas();

async function converter(bytes: Uint8Array, tipo: TipoImagem): Promise<ResultadoProcessamento> {
  try {
    const entrada = sharp(bytes, { failOn: 'truncated', limitInputPixels: LIMITE_PIXELS });
    const meta = await entrada.metadata();
    if (meta.format !== tipo) return { ok: false, erro: 'ilegivel' };
    const { data, info } = await entrada
      .rotate()
      .resize({ width: MAIOR_LADO, height: MAIOR_LADO, fit: 'inside', withoutEnlargement: true })
      .toColourspace('srgb')
      .webp({ quality: QUALIDADE_WEBP })
      .toBuffer({ resolveWithObject: true });
    return { ok: true, imagem: { bytes: new Uint8Array(data), largura: info.width, altura: info.height } };
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    return { ok: false, erro: /pixel limit/iu.test(msg) ? 'resolucao' : 'ilegivel' };
  }
}

export function processarImagem(bytes: Uint8Array, tipo: TipoImagem): Promise<ResultadoProcessamento> {
  return semaforo.executar(() => converter(bytes, tipo));
}
