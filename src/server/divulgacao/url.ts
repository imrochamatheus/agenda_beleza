import { validarEnv } from '@/server/env';

/**
 * URL absoluta de um caminho da app (D-052 RN-1): sempre `APP_URL` do ambiente em execução, nunca o `Host`.
 * Chame em cada requisição, nunca no escopo do módulo: a imagem é compilada sem `APP_URL`.
 */
export function urlAbsoluta(caminho: string): string {
  return new URL(caminho, validarEnv(process.env).APP_URL).toString();
}
