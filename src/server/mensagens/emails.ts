import { formatarData } from '@/lib/format';
import { siteConfig } from '@/lib/site';

import { linhaDoItem, selecionarItens, umaLinha } from './parametros';
import type { ItemDosParametros } from './parametros';
import type { TipoRegistravel } from './tipos';

// Textos dos e-mails da reserva (D-056 §4). Puro. Sem nome nem telefone da cliente de propósito (E-6): o
// endereço não é verificado e pode ser de outra pessoa. O resultado pode conter o link do convite: só vai à porta.

export type DadosDeEmail = {
  salaoNome: string;
  fuso: string;
  itens: readonly ItemDosParametros[];
  /** Revisão da mensagem: escolhe os itens de `remarcacao` e `cancelamento`. */
  revisao: number;
  contato: string;
  /** Link da avaliação; obrigatório em `convite_avaliacao`, ignorado nos outros. */
  link?: string;
};

export type EmailMontado = { assunto: string; texto: string };

export function montarEmail(tipo: TipoRegistravel, d: DadosDeEmail): EmailMontado {
  const salao = umaLinha(d.salaoNome);
  const { assunto, corpo } = tipo === 'convite_avaliacao' ? convite(salao, d) : comItens(tipo, salao, d);
  const rodape = `Mensagem automática enviada pelo ${siteConfig.name} em nome do salão ${salao}. Não responda a este e-mail.`;
  return { assunto, texto: `Olá!\n\n${corpo}\n\n${rodape}` };
}

function convite(salao: string, d: DadosDeEmail) {
  if (!d.link) throw new RangeError('e-mail de convite sem link');
  return {
    assunto: `Como foi seu atendimento no ${salao}?`,
    corpo: `Obrigado por ter vindo ao ${salao}. Conte como foi por este link, que é só seu:\n${d.link}\n\nQualquer dúvida, fale com o salão: ${d.contato}`,
  };
}

function comItens(tipo: Exclude<TipoRegistravel, 'convite_avaliacao'>, salao: string, d: DadosDeEmail) {
  const alvo = selecionarItens(tipo, d.itens, d.revisao);
  const data = formatarData(alvo[0].inicio, d.fuso);
  const itens = alvo.map((i) => linhaDoItem(i, d.fuso)).join('\n');
  const mudar = `Se precisar mudar algo, fale com o salão: ${d.contato}`;
  switch (tipo) {
    case 'lembrete':
      return {
        assunto: `Lembrete: seu horário no ${salao} em ${data}`,
        corpo: `Lembrete do seu horário no ${salao}, em ${data}:\n${itens}\n\n${mudar}`,
      };
    case 'remarcacao':
      // "Foi remarcado" é neutro: serve também quando a própria pessoa remarcar (D-058).
      return {
        assunto: `Seu horário no ${salao} foi remarcado para ${data}`,
        corpo: `Seu horário no ${salao} foi remarcado. O novo dia e hora: ${data}\n${itens}\n\n${mudar}`,
      };
    case 'cancelamento': {
      const restou = d.itens.some((i) => i.status === 'confirmado');
      return {
        assunto: `Horário cancelado no ${salao} em ${data}`,
        corpo: `Foi cancelado no ${salao}, em ${data}:\n${itens}\n\n${restou ? 'Os outros serviços dessa reserva continuam marcados.\n\n' : ''}Qualquer dúvida, fale com o salão: ${d.contato}`,
      };
    }
  }
}
