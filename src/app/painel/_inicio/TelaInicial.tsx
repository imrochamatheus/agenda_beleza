import { BlocoDoDia } from './BlocoDoDia';
import { EnderecoPublico } from './EnderecoPublico';
import estilos from './Inicio.module.css';
import type { ModeloDoInicio } from './montagem';
import { PassosEssenciais } from './PassosEssenciais';
import { PassosOpcionais } from './PassosOpcionais';

/**
 * Tela inicial do painel (D-054), "a folha do dia". Só apresenta o modelo pronto de textos e hrefs: usada pela
 * página real e pela vitrine /dev/painel. Ordem do DOM = ordem visual = ordem de Tab, em qualquer largura.
 */
export function TelaInicial({ modelo }: { modelo: ModeloDoInicio }) {
  const { passos, dia, pagina, opcionais } = modelo;
  return (
    <div className={estilos.tela}>
      <h1>{modelo.saudacao}</h1>
      <div className={estilos.pagina}>
        {passos !== null ? <PassosEssenciais passos={passos} /> : null}
        <div className={estilos.colunas}>
          <BlocoDoDia dia={dia} />
          {pagina !== null ? (
            <div className={estilos.lateral}>
              <EnderecoPublico pagina={pagina} />
              {opcionais.length > 0 ? <PassosOpcionais itens={opcionais} /> : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
