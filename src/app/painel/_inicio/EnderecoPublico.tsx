import { CopiarLink } from './CopiarLink';
import estilos from './Inicio.module.css';
import type { ModeloDoInicio } from './montagem';
import { TEXTOS_PAGINA } from './textos';

/** Estado e endereço da página pública (D-054 §6.4). O endereço é texto selecionável e link, sem JavaScript. */
export function EnderecoPublico({ pagina }: { pagina: NonNullable<ModeloDoInicio['pagina']> }) {
  const { endereco } = pagina;
  return (
    <section className={estilos.secaoLateral} aria-labelledby="titulo-pagina">
      <h2 id="titulo-pagina" className={estilos.tituloSecao}>
        {TEXTOS_PAGINA.titulo}
      </h2>
      <p>{pagina.frase}</p>
      {endereco !== null ? (
        <p>
          <a className={estilos.link} href={endereco.href}>
            {endereco.texto}
          </a>
        </p>
      ) : null}
      {endereco?.copiar ? <CopiarLink endereco={endereco.texto} /> : null}
    </section>
  );
}
