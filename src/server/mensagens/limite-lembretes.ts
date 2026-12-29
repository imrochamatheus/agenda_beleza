import { instanteDeHoraLocal, partesLocais } from '@/server/tempo/fuso';

/** Mês civil de `agora` no fuso do salão, `[de, ate)` em UTC (D-056 C-4). Puro: não depende do fuso do processo. */
export function mesCivil(agora: Date, fuso: string): { de: Date; ate: Date } {
  const { ano, mes } = partesLocais(agora, fuso).data;
  const proximo = mes === 12 ? { ano: ano + 1, mes: 1 } : { ano, mes: mes + 1 };
  return {
    de: instanteDeHoraLocal({ ano, mes, dia: 1 }, 0, fuso),
    ate: instanteDeHoraLocal({ ...proximo, dia: 1 }, 0, fuso),
  };
}
