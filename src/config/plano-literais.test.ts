import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

// D-055 CA-2: preço, promoção e data limite só em plano.ts. As migrações ficam fora (são SQL).
const RAIZ = process.cwd();
const PERMITIDO = 'src/config/plano.ts';
const LITERAL = /\b(?:7900|3999|1999)\b|R\$\s?79\b|\b(?:39|19),99\b|2027-02-28/;

function arquivos(pasta: string): string[] {
  return readdirSync(pasta).flatMap((nome) => {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) return nome === 'generated' ? [] : arquivos(caminho);
    return /\.tsx?$/.test(nome) && !/\.test\.tsx?$/.test(nome) ? [caminho] : [];
  });
}

describe('valores do plano', () => {
  it('nenhum literal fora de plano.ts', () => {
    const lidos = [...arquivos(join(RAIZ, 'src')), ...arquivos(join(RAIZ, 'prisma'))];
    expect(lidos.length).toBeGreaterThan(300);
    const achados = lidos.filter((c) => LITERAL.test(readFileSync(c, 'utf8'))).map((c) => relative(RAIZ, c).split(sep).join('/'));
    expect(achados).toEqual([PERMITIDO]);
  });

  it.each(['= 7900;', 'const x = 3999', '1999,', 'R$ 79,00', 'R$\u00a079', 'R$ 39,99', '19,99', "'2027-02-28'"])('reconhece %j', (t) => {
    expect(LITERAL.test(t)).toBe(true);
  });

  it.each(['17900', '39990', 'R$ 790', '2027-02-27'])('não confunde %j', (t) => {
    expect(LITERAL.test(t)).toBe(false);
  });
});
