import { ROTAS } from '@/config/navegacao';
import { formatarData, formatarMoeda } from '@/lib/format';
import { siteConfig } from '@/lib/site';
import type { MensagemEmail } from '@/server/integrations/email/port';

export type DadosDoAviso = {
  para: string;
  nomeSalao: string;
  valorAtual: number;
  valorNovo: number;
  /** Data a partir da qual vale o valor novo, mostrada no fuso do salão. */
  vigencia: Date;
  fuso: string;
  appUrl: string;
};

/** Aviso do novo valor (D-055 RN-11): puro, texto simples. Lança só com APP_URL inválida. */
export function montarEmailReajuste(d: DadosDoAviso): MensagemEmail {
  const data = formatarData(d.vigencia, d.fuso);
  const texto = [
    'Olá!',
    '',
    `Que bom ter o salão "${d.nomeSalao}" no ${siteConfig.name}. O valor promocional da sua assinatura está chegando ao fim, e queremos contar com antecedência o que muda:`,
    '',
    `Hoje você paga: ${formatarMoeda(d.valorAtual)} por mês`,
    `Novo valor: ${formatarMoeda(d.valorNovo)} por mês`,
    `Começa a valer em: ${data}`,
    '',
    'Para continuar, você não precisa fazer nada. A sua agenda segue funcionando do mesmo jeito.',
    '',
    `Se preferir não continuar, cancele antes de ${data}, na página Assinatura do seu painel:`,
    new URL(ROTAS.assinatura, d.appUrl).toString(),
    '',
  ].join('\n');
  return { para: d.para, assunto: `Sua assinatura do ${siteConfig.name} terá um novo valor em ${data}`, texto };
}
