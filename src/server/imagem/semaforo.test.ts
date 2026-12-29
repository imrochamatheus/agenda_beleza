import { describe, expect, it } from 'vitest';

import { criarSemaforo, FilaCheia } from './semaforo';

describe('criarSemaforo', () => {
  it('respeita o máximo e a ordem, recusa além da fila e libera a vaga mesmo com falha', async () => {
    const s = criarSemaforo(1, 1);
    const ordem: string[] = [];
    let soltar = () => {};
    const a = s.executar(async () => {
      await new Promise<void>((ok) => (soltar = ok));
      ordem.push('a');
      throw new Error('falhou');
    });
    const b = s.executar(async () => ordem.push('b'));
    await expect(s.executar(async () => ordem.push('c'))).rejects.toBeInstanceOf(FilaCheia);
    expect([s.ativas(), ordem]).toEqual([1, []]);
    soltar();
    await expect(a).rejects.toThrow('falhou');
    await b;
    expect([s.ativas(), ordem]).toEqual([0, ['a', 'b']]);
  });
});
