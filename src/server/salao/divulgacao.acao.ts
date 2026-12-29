import { defineAcao } from '@/server/tenant/define-acao';

import * as servico from './divulgacao';
import type { FormatoDoQr } from './divulgacao';

/** Arquivo do QR code do salão da sessão (D-052 RN-25). `leitura`: vale em toda situação do salão. */
export const baixarQrDoSalao = defineAcao<FormatoDoQr, Response>({ papeis: ['gestor'], capacidade: 'leitura' }, (ctx, formato) =>
  servico.qrDoSalao(ctx, formato),
);
