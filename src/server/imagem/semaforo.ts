// Limite de trabalhos de CPU/memória simultâneos no processo (D-021 A-7, D-052 §3.6).

/** Fila de espera cheia: o chamador responde "tente de novo". */
export class FilaCheia extends Error {
  constructor() {
    super('Fila de processamento cheia.');
    this.name = 'FilaCheia';
  }
}

export type Semaforo = { executar<T>(tarefa: () => Promise<T>): Promise<T>; ativas(): number };

/** No máximo `max` tarefas ao mesmo tempo, em ordem de chegada; além de `filaMax` esperando, lança `FilaCheia`. */
export function criarSemaforo(max: number, filaMax = Infinity): Semaforo {
  let ativas = 0;
  const espera: Array<() => void> = [];
  return {
    ativas: () => ativas,
    async executar(tarefa) {
      if (ativas < max) {
        ativas += 1;
      } else {
        if (espera.length >= filaMax) throw new FilaCheia();
        await new Promise<void>((ok) => espera.push(ok)); // quem libera passa a vaga direto
      }
      try {
        return await tarefa();
      } finally {
        const proximo = espera.shift();
        if (proximo) proximo();
        else ativas -= 1;
      }
    },
  };
}
