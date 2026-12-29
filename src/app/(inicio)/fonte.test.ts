import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

// next/font/local é uma macro de compilação do Next: o dublê registra as opções (como em fontes.test.ts).
const chamadas = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock('next/font/local', () => ({
  default: (opcoes: Record<string, unknown>) => {
    chamadas.push(opcoes);
    return { className: 'cls', variable: `var${String(opcoes.variable)}`, style: { fontFamily: 'x' } };
  },
}));

const { fonteInicio } = await import('./fonte');

const pasta = (nome: string) => fileURLToPath(new URL(`../_fontes/${nome}`, import.meta.url));

describe('fonte da página inicial (D-053)', () => {
  it('declara a Outfit local com swap, variável CSS e fallbacks', () => {
    expect(chamadas).toEqual([
      {
        src: '../_fontes/outfit-latin-wght-normal.woff2',
        weight: '100 900',
        style: 'normal',
        display: 'swap',
        variable: '--fonte-inicio',
        fallback: ['system-ui', 'sans-serif'],
        adjustFontFallback: 'Arial',
      },
    ]);
    expect(fonteInicio.variable).toBe('var--fonte-inicio');
  });

  it('assinatura wOF2, sha256 conferido e licença OFL 1.1 ao lado', () => {
    const bytes = readFileSync(pasta('outfit-latin-wght-normal.woff2'));
    expect(bytes.subarray(0, 4).toString('latin1')).toBe('wOF2');
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(
      '9e30df840c5a2a5d9a6f5f5b543bb39828711b2639efa4cbeaab36d2ed998ccc',
    );
    const licenca = readFileSync(pasta('OFL-Outfit.txt'), 'utf8');
    expect(licenca).toContain('SIL Open Font License, Version 1.1');
    expect(licenca).toContain('The Outfit Project Authors');
  });
});
