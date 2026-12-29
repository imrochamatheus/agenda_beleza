import qrcode from 'qrcode-generator';

// QR code montado no servidor, sem JavaScript no cliente e sem requisição externa: cadastro do TOTP (D-034 RN-6) e
// link do salão (D-052 RN-23). Único arquivo que importa `qrcode-generator` (regra ESLint).

/** Margem branca, em módulos, exigida para a leitura. */
export const MARGEM_QR = 4;

/** Módulos do QR (true = preto), sem a margem. Correção de erro M. */
export function matrizQr(conteudo: string): boolean[][] {
  const qr = qrcode(0, 'M');
  qr.addData(conteudo);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, l) => Array.from({ length: n }, (_, c) => qr.isDark(l, c)));
}

function montarSvg(conteudo: string, rotulo: string, xmlns: string): string {
  const matriz = matrizQr(conteudo);
  const caminho = matriz
    .flatMap((linha, l) => linha.map((escuro, c) => (escuro ? `M${c + MARGEM_QR} ${l + MARGEM_QR}h1v1h-1z` : '')))
    .join('');
  const lado = matriz.length + MARGEM_QR * 2;
  const rotuloSeguro = rotulo.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
  return (
    `<svg${xmlns} viewBox="0 0 ${lado} ${lado}" role="img" aria-label="${rotuloSeguro}" shape-rendering="crispEdges">` +
    `<rect width="${lado}" height="${lado}" fill="white"/><path d="${caminho}" fill="black"/></svg>`
  );
}

/** SVG para o HTML (módulos como um único <path>) com `role="img"` e `aria-label`. Sem URL no markup. */
export function gerarQrSvg(conteudo: string, rotulo: string): string {
  return montarSvg(conteudo, rotulo, '');
}

/** O mesmo SVG com `xmlns`: abre sozinho como arquivo. */
export function qrSvgArquivo(conteudo: string, rotulo: string): string {
  return montarSvg(conteudo, rotulo, ' xmlns="http://www.w3.org/2000/svg"');
}
