import { lerAntecedenciaLembreteMs } from '@/server/env';

/** Antecedência do lembrete (D-056 L-3) do ambiente do worker, lida a cada uso; já validada ao iniciar. */
export const antecedenciaLembreteMs = (): number => lerAntecedenciaLembreteMs(process.env);
