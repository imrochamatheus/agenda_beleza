import { validarEnv } from '@/server/env';

/** `APP_URL` do ambiente do worker (já validada ao iniciar): o pipeline e os handlers não leem o ambiente. */
export const appUrl = (): string => validarEnv(process.env).APP_URL;
