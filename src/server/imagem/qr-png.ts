import sharp from 'sharp';

import { MARGEM_QR } from '@/server/qr';

export const LADO_MINIMO_QR = 1024;

/** PNG preto e branco do QR (D-052 RN-23): margem de 4 módulos e módulos com um número inteiro de pixels. */
export async function matrizParaPng(matriz: readonly (readonly boolean[])[]): Promise<Buffer> {
  const lado = matriz.length + MARGEM_QR * 2;
  const pixels = Buffer.alloc(lado * lado, 255);
  matriz.forEach((linha, l) =>
    linha.forEach((escuro, c) => {
      if (escuro) pixels[(l + MARGEM_QR) * lado + c + MARGEM_QR] = 0;
    }),
  );
  const final = lado * Math.ceil(LADO_MINIMO_QR / lado);
  return sharp(pixels, { raw: { width: lado, height: lado, channels: 1 } })
    .resize(final, final, { kernel: 'nearest' })
    .png()
    .toBuffer();
}
