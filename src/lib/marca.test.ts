import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { ICONE_DA_ABA, ICONE_DO_CELULAR, LETRA, PALAVRA, svgDoIcone } from './marca';

// D-053: CA-1, CA-8, CA-10, CA-12 e CA-15. Lê os arquivos do repositório.
const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const ler = (caminho: string) => readFileSync(join(RAIZ, caminho), 'utf8');

const semComentarios = (texto: string) => texto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const PRODUCAO = ['src', 'prisma'].flatMap((pasta) =>
  readdirSync(join(RAIZ, pasta), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.(ts|tsx|css|sql)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name))
    .map((e) => relative(RAIZ, join(e.parentPath, e.name)).split(sep).join('/'))
    .filter((rel) => !rel.startsWith('src/generated/'))
    .map((rel) => ({ rel, texto: ler(rel) })),
);
const com = (teste: RegExp, limpar = (t: string) => t) =>
  PRODUCAO.filter((a) => teste.test(limpar(a.texto))).map((a) => a.rel);

const CORES = (() => {
  const css = ler('src/app/globals.css');
  const token = (papel: string) => new RegExp(`--cor-inicio-${papel}: (#[0-9a-f]{6});`).exec(css)![1];
  return { fundo: token('principal'), letra: token('sobre-principal'), estrela: token('destaque') };
})();

describe('nome em um só lugar (CA-1, CA-8)', () => {
  it('a varredura enxerga o código', () => {
    expect(PRODUCAO.length).toBeGreaterThan(300);
    expect(PRODUCAO.some((a) => a.rel.startsWith('prisma/'))).toBe(true);
  });

  it('o nome antigo não aparece e o novo só é escrito em site.ts', () => {
    expect(com(/Agenda Beleza/i)).toEqual([]);
    // Fora de comentário e de importação (o arquivo do mascote tem o nome).
    expect(com(/plim/i, (t) => semComentarios(t).replace(/^import .*$/gm, ''))).toEqual(['src/lib/site.ts']);
  });

  it('nenhum domínio do produto no código nem na documentação', () => {
    const dominio = new RegExp(['plimar' + 'cou', 'vaide' + 'plim'].join('|'), 'i');
    expect(com(dominio)).toEqual([]);
    for (const doc of ['README.md', '.env.example', 'docs/GUIA_TESTES_LOCAIS.md', 'docs/whatsapp-templates.md']) {
      expect(dominio.test(ler(doc)), doc).toBe(false);
      expect(ler(doc), doc).not.toMatch(/Agenda Beleza/);
    }
  });
});

describe('geometria única (CA-10)', () => {
  const caminhos = (svg: string) => [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);

  it('é a dos desenhos de referência', () => {
    const palavra = ler('docs/demandas/D-053/referencia/plim-palavra.svg');
    expect(caminhos(palavra)).toEqual([PALAVRA.traco.d, PALAVRA.estrela.d]);
    expect(palavra).toContain(`<circle cx="${PALAVRA.circulo.cx}" cy="${PALAVRA.circulo.cy}" r="${PALAVRA.circulo.r}">`);
    expect(palavra).toContain(`stroke-width="${PALAVRA.traco.largura}"`);
    const icone = ler('docs/demandas/D-053/referencia/plim-icone.svg');
    expect(caminhos(icone)).toEqual([LETRA.traco.d, LETRA.estrela.d]);
    expect(icone).toContain(`stroke-width="${LETRA.traco.largura}"`);
    expect(icone).toContain(`stroke-width="${LETRA.estrela.contorno}"`);
  });

  it('cada desenho aparece só em marca.ts, e os cabeçalhos não escrevem o nome', () => {
    for (const d of [PALAVRA.traco.d, PALAVRA.estrela.d, LETRA.traco.d, LETRA.estrela.d]) {
      expect(PRODUCAO.filter((a) => a.texto.includes(d)).map((a) => a.rel)).toEqual(['src/lib/marca.ts']);
    }
    const componentes = PRODUCAO.filter((a) => a.rel.startsWith('src/components/') && a.texto.includes('siteConfig.name'));
    expect(componentes.map((a) => a.rel)).toEqual(['src/components/layout/PalavraDaMarca.tsx']);
  });
});

describe('ícones gerados (CA-10, CA-12, CA-15)', () => {
  /** Largura, altura e tipo de cor (2 = RGB sem transparência, 6 = RGBA) do cabeçalho do PNG. */
  const cabecalhoPng = (b: Buffer) => {
    expect(b.subarray(1, 4).toString('latin1')).toBe('PNG');
    return { largura: b.readUInt32BE(16), altura: b.readUInt32BE(20), cor: b[25] };
  };

  it('icon.svg é o da fonte; se falhar, rode `npm run icones`', () => {
    expect(ler('src/app/icon.svg')).toBe(svgDoIcone(ICONE_DA_ABA, CORES));
  });

  it('o ícone do celular ocupa o quadro até as bordas, sem raio', () => {
    expect(svgDoIcone(ICONE_DO_CELULAR, CORES)).toContain(`<rect width="100" height="100" fill="${CORES.fundo}"/>`);
    expect(cabecalhoPng(readFileSync(join(RAIZ, 'src/app/apple-icon.png')))).toEqual({ largura: 180, altura: 180, cor: 2 });
  });

  it('favicon.ico traz 16×16 e 32×32 com cantos transparentes', () => {
    const ico = readFileSync(join(RAIZ, 'src/app/favicon.ico'));
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)]).toEqual([0, 1, 2]);
    const imagens = [0, 1].map((i) => {
      const inicio = ico.readUInt32LE(6 + 16 * i + 12);
      return cabecalhoPng(ico.subarray(inicio, inicio + ico.readUInt32LE(6 + 16 * i + 8)));
    });
    expect(imagens).toEqual([
      { largura: 16, altura: 16, cor: 6 },
      { largura: 32, altura: 32, cor: 6 },
    ]);
  });
});
