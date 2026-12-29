// Gera src/app/{icon.svg,favicon.ico,apple-icon.png} a partir de src/lib/marca.ts e das cores da página
// inicial em globals.css. Rode `npm run icones` na raiz do projeto quando o desenho ou a paleta mudar.
// Usa o Chromium do Playwright (`npx playwright install chromium`): nenhuma dependência nova.
import { readFileSync, writeFileSync } from 'node:fs';

import { chromium } from '@playwright/test';

import { ICONE_DA_ABA, ICONE_DO_CELULAR, svgDoIcone, type CoresDoIcone } from '../src/lib/marca';

const css = readFileSync('src/app/globals.css', 'utf8');
function token(papel: string): string {
  const valor = new RegExp(`--cor-inicio-${papel}:\\s*(#[0-9a-f]{6});`).exec(css)?.[1];
  if (!valor) throw new Error(`token --cor-inicio-${papel} ausente em globals.css`);
  return valor;
}

/** ICO com entradas em PNG: cabeçalho de 6 bytes, 16 bytes por imagem e os arquivos em sequência. */
function montarIco(imagens: { lado: number; png: Buffer }[]): Buffer {
  const cabecalho = Buffer.alloc(6 + 16 * imagens.length);
  cabecalho.writeUInt16LE(1, 2);
  cabecalho.writeUInt16LE(imagens.length, 4);
  let posicao = cabecalho.length;
  imagens.forEach(({ lado, png }, i) => {
    const entrada = 6 + 16 * i;
    cabecalho.writeUInt8(lado, entrada);
    cabecalho.writeUInt8(lado, entrada + 1);
    cabecalho.writeUInt16LE(1, entrada + 4);
    cabecalho.writeUInt16LE(32, entrada + 6);
    cabecalho.writeUInt32LE(png.length, entrada + 8);
    cabecalho.writeUInt32LE(posicao, entrada + 12);
    posicao += png.length;
  });
  return Buffer.concat([cabecalho, ...imagens.map((i) => i.png)]);
}

const cores: CoresDoIcone = {
  fundo: token('principal'),
  letra: token('sobre-principal'),
  estrela: token('destaque'),
};
const daAba = svgDoIcone(ICONE_DA_ABA, cores);
const doCelular = svgDoIcone(ICONE_DO_CELULAR, cores);

const navegador = await chromium.launch();
try {
  const pagina = await navegador.newPage();
  const png = async (svg: string, lado: number): Promise<Buffer> => {
    await pagina.setViewportSize({ width: lado, height: lado });
    await pagina.setContent(`<style>body{margin:0}svg{display:block;width:${lado}px;height:${lado}px}</style>${svg}`);
    return pagina.screenshot({ omitBackground: true });
  };
  writeFileSync('src/app/icon.svg', daAba);
  writeFileSync(
    'src/app/favicon.ico',
    montarIco([
      { lado: 16, png: await png(daAba, 16) },
      { lado: 32, png: await png(daAba, 32) },
    ]),
  );
  writeFileSync('src/app/apple-icon.png', await png(doCelular, 180));
} finally {
  await navegador.close();
}
console.log('Ícones gerados em src/app: icon.svg, favicon.ico e apple-icon.png.');
