import { LinkBotao } from '@/components/ui/LinkBotao';

import estilos from './Inicio.module.css';
import type { ModeloDoInicio, PassoDoInicio } from './montagem';
import { TEXTOS_PASSOS } from './textos';

function Conteudo({ passo }: { passo: PassoDoInicio }) {
  if (passo.estado === 'feito') {
    return (
      <p className={estilos.passoFeito}>
        {passo.titulo} · {TEXTOS_PASSOS.feito}
      </p>
    );
  }
  const texto = passo.texto === null ? null : <p className={estilos.apoio}>{passo.texto}</p>;
  if (passo.estado === 'atual') {
    return (
      <>
        <h3 className={estilos.tituloDoPasso}>{passo.titulo}</h3>
        {texto}
        <p>
          <LinkBotao href={passo.acao.href} variante="primaria">
            {passo.acao.rotulo}
          </LinkBotao>
        </p>
      </>
    );
  }
  return (
    <>
      <p>
        <a className={estilos.linkForte} href={passo.acao.href}>
          {passo.titulo}
        </a>
      </p>
      {texto}
    </>
  );
}

/** Passos essenciais (D-054 §6.3): a única superfície preenchida da tela; some quando todos terminam. */
export function PassosEssenciais({ passos }: { passos: NonNullable<ModeloDoInicio['passos']> }) {
  return (
    <section className={estilos.passos} aria-labelledby="titulo-passos">
      <h2 id="titulo-passos" className={estilos.tituloSecao}>
        {TEXTOS_PASSOS.titulo}
      </h2>
      <p className={estilos.apoio}>{passos.progresso}</p>
      {/* role: o Safari tira a semântica de lista com `list-style: none`. */}
      <ol role="list" className={estilos.listaDePassos}>
        {passos.itens.map((passo, i) => (
          <li key={passo.chave} className={estilos.passo} aria-current={passo.estado === 'atual' ? 'step' : undefined}>
            <span className={estilos.numero} aria-hidden="true">
              {i + 1}
            </span>
            <div className={estilos.corpoDoPasso}>
              <Conteudo passo={passo} />
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
