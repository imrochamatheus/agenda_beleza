import { PalavraDaMarca } from '@/components/layout/PalavraDaMarca';
import { ROTAS } from '@/config/navegacao';

import estilos from './inicio.module.css';

/** Marca da página inicial (cabeçalho e rodapé). O desenho é o mesmo dos cabeçalhos internos. */
export function Marca() {
  return (
    <a href={ROTAS.inicio} className={estilos.marca}>
      <PalavraDaMarca />
    </a>
  );
}
