import estilos from './Inicio.module.css';
import type { ModeloDoInicio } from './montagem';
import { TEXTOS_OPCIONAIS } from './textos';

/** Recomendados pendentes (D-054 §6.5): lista compacta, sem afetar "pode receber reservas". */
export function PassosOpcionais({ itens }: { itens: ModeloDoInicio['opcionais'] }) {
  return (
    <section className={estilos.secaoLateral} aria-labelledby="titulo-opcionais">
      <h2 id="titulo-opcionais" className={estilos.tituloSecao}>
        {TEXTOS_OPCIONAIS.titulo}
      </h2>
      <p className={estilos.apoio}>{TEXTOS_OPCIONAIS.apoio}</p>
      <ul role="list" className={estilos.listaDeOpcionais}>
        {itens.map((i) => (
          <li key={i.chave}>
            <a className={estilos.linkForte} href={i.href}>
              {i.rotulo}
            </a>
            <p className={estilos.apoio}>{i.apoio}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
