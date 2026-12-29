import { ROTAS } from '@/config/navegacao';
import { siteConfig } from '@/lib/site';

import estilos from './inicio.module.css';

/** Marca da página inicial (cabeçalho e rodapé). Hoje é o nome em texto; o desenho futuro entra só aqui. */
export function Marca() {
  return (
    <a href={ROTAS.inicio} className={estilos.marca}>
      {siteConfig.name}
    </a>
  );
}
