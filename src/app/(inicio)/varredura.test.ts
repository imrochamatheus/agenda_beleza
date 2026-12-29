import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { siteConfig } from '@/lib/site';

// R2-CA-1 e CA-26 (D-053): lê os arquivos. A cor literal é conferida em src/components/conformidade.test.ts.
const SRC = fileURLToPath(new URL('../../', import.meta.url));
const PASTA = 'app/(inicio)/';

const semComentarios = (texto: string) =>
  texto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const ARQUIVOS = readdirSync(SRC, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && /\.(ts|tsx|css)$/.test(e.name) && !/\.test\.(ts|tsx)$/.test(e.name))
  .map((e) => join(e.parentPath, e.name))
  .map((caminho) => ({
    rel: relative(SRC, caminho).split(sep).join('/'),
    texto: semComentarios(readFileSync(caminho, 'utf8')),
  }));
const DA_PAGINA = ARQUIVOS.filter((a) => a.rel.startsWith(PASTA));

/** Regras quebradas num arquivo da página. */
function problemas(texto: string): string[] {
  const regras: [string, boolean][] = [
    ['plim', /plim/i.test(texto.replace(/^import .*$/gm, ''))],
    ['componente cliente', /['"]use client['"]/.test(texto)],
    ['next/link', /['"]next\/link['"]/.test(texto)],
    ['foto', /<img\b(?! src=\{mascote\.src\})|['"]next\/image['"]/.test(texto)],
    ['preço ou prazo literal', /39,99|19,99|30 dias/.test(texto)],
  ];
  return regras.filter(([, quebrada]) => quebrada).map(([nome]) => nome);
}

const TOKENS_DA_PAGINA = /--cor-inicio-|--fonte-inicio/;

/** Seletores com fundo colorido que não declaram a cor de texto que faz par com ele. */
function fundosSemPar(css: string): string[] {
  const faltas: string[] = [];
  for (const [, seletor, corpo] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const fundo = /background(?:-color)?:[^;]*--cor-inicio-(principal|destaque|suave|escura)(?:-forte)?\)/.exec(corpo);
    if (!fundo) continue;
    const texto = /(?:^|[\s;])color:\s*var\(--cor-inicio-([a-z-]+)\)/.exec(corpo);
    if (texto?.[1] !== `sobre-${fundo[1]}`) faltas.push(seletor.trim());
  }
  return faltas;
}

describe('sanidade: cada regra recusa um caso ruim', () => {
  it.each([
    ['<p>Tocou, Plim</p>', 'plim'],
    [`<p>${siteConfig.name.toUpperCase()}</p>`, 'plim'],
    ["'use client';", 'componente cliente'],
    ["import Link from 'next/link';", 'next/link'],
    ['<img src="/x.png" />', 'foto'],
    ['<p>R$ 39,99</p>', 'preço ou prazo literal'],
    ['<p>R$ 19,99</p>', 'preço ou prazo literal'],
    ['<p>30 dias grátis</p>', 'preço ou prazo literal'],
  ])('%s', (texto, regra) => {
    expect(problemas(texto)).toEqual([regra]);
  });

  it('importação do arquivo da marca e o mascote passam', () => {
    expect(problemas("import mascote from './plim-atendendo.svg';\n<img src={mascote.src} alt=\"\" />")).toEqual([]);
  });

  it('horários com 30 minutos passam', () => {
    expect(problemas("['09:30', '10:30']")).toEqual([]);
  });

  it('acusa token fora da página e fundo sem o texto que faz par', () => {
    expect(TOKENS_DA_PAGINA.test('.a { color: var(--cor-inicio-tinta); }')).toBe(true);
    expect(TOKENS_DA_PAGINA.test('.a { font-family: var(--fonte-inicio); }')).toBe(true);
    expect(fundosSemPar('.a { background: var(--cor-inicio-principal); }')).toEqual(['.a']);
    expect(
      fundosSemPar('.b:hover { background: var(--cor-inicio-destaque-forte); color: var(--cor-inicio-tinta); }'),
    ).toEqual(['.b:hover']);
    expect(
      fundosSemPar('.c { background: var(--cor-inicio-suave); border-color: var(--cor-inicio-sobre-suave); }'),
    ).toEqual(['.c']);
    expect(
      fundosSemPar('.d { background: var(--cor-inicio-escura); color: var(--cor-inicio-sobre-escura); }'),
    ).toEqual([]);
  });
});

describe('página inicial', () => {
  it('a varredura enxerga os arquivos', () => {
    expect(DA_PAGINA.map((a) => a.rel.slice(PASTA.length)).sort()).toEqual([
      'Duvidas.tsx',
      'Ilustracoes.tsx',
      'Marca.tsx',
      'fonte.ts',
      'inicio.module.css',
      'page.tsx',
    ]);
  });

  it('sem marca escrita à mão, componente cliente, foto, preço ou prazo literal', () => {
    expect(DA_PAGINA.flatMap((a) => problemas(a.texto).map((p) => `${a.rel}: ${p}`))).toEqual([]);
  });

  it('tokens e fonte da página não são usados fora dela, salvo na demonstração da marca', () => {
    const fora = ARQUIVOS.filter((a) => !a.rel.startsWith(PASTA) && a.rel !== 'app/globals.css');
    const usos = fora.filter((a) => TOKENS_DA_PAGINA.test(a.texto));
    expect(fora.length).toBeGreaterThan(100);
    expect(usos.map((a) => a.rel)).toEqual(['app/dev/componentes/Vitrine.module.css']);
    expect(usos[0].texto.match(/--(?:cor|fonte)-inicio[a-z-]*/g)).toEqual(['--cor-inicio-principal']);
  });

  it('todo fundo colorido declara o texto que faz par com ele', () => {
    const css = DA_PAGINA.find((a) => a.rel.endsWith('.css'))!.texto;
    expect(css).toContain('var(--cor-inicio-principal)');
    expect(fundosSemPar(css)).toEqual([]);
  });
});
