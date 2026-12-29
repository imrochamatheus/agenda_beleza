import type { ReactNode } from 'react';

import type { VarianteBotao } from './Button';
import botao from './Button.module.css';
import { classes } from './campo';
import estilos from './LinkBotao.module.css';

export type LinkBotaoProps = {
  href: string;
  variante?: VarianteBotao;
  /** O destino é um arquivo: o navegador baixa em vez de abrir. */
  download?: boolean;
  children: ReactNode;
};

/** Link com a aparência de `Button` (que não tem `href`): navegação GET ou download, sem JavaScript. */
export function LinkBotao({ href, variante = 'secundaria', download, children }: LinkBotaoProps) {
  return (
    <a href={href} download={download} className={classes(botao.botao, botao[variante], estilos.linkBotao)}>
      {children}
    </a>
  );
}
