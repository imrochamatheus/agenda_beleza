import { LinkBotao } from '@/components/ui/LinkBotao';
import { RoteiroDoDia } from '@/components/ui/RoteiroDoDia';

import estilos from './Inicio.module.css';
import type { ModeloDoInicio } from './montagem';
import { TEXTOS_DIA, TEXTOS_JORNADA } from './textos';

/** "Hoje" (D-054 §6.1, §6.2): data, condições do dia, ações, próximos atendimentos e pendências. */
export function BlocoDoDia({ dia }: { dia: ModeloDoInicio['dia'] }) {
  const { acoes, jornada } = dia;
  const mais =
    dia.mais === null ? null : (
      <a className={estilos.link} href={dia.mais.href}>
        {dia.mais.rotulo}
      </a>
    );
  return (
    <section className={estilos.dia} aria-labelledby="titulo-hoje">
      <div>
        <h2 id="titulo-hoje" className={estilos.tituloHoje}>
          {TEXTOS_DIA.titulo}
        </h2>
        <p className={estilos.resumo}>
          {dia.data}
          {dia.total !== null ? (
            <>
              {' · '}
              <strong>{dia.total}</strong>
            </>
          ) : null}
        </p>
      </div>
      {dia.condicoes.map((texto, i) => (
        <p key={i} className={estilos.condicao}>
          {texto}
        </p>
      ))}
      <div className={estilos.acoes}>
        {acoes.novaReserva !== null ? (
          <LinkBotao href={acoes.novaReserva.href} variante={acoes.novaReserva.primaria ? 'primaria' : 'secundaria'}>
            {TEXTOS_DIA.novaReserva}
          </LinkBotao>
        ) : null}
        <LinkBotao href={acoes.verAgenda}>{TEXTOS_DIA.verAgenda}</LinkBotao>
      </div>
      {dia.vazio === null ? (
        <RoteiroDoDia rotulo={TEXTOS_DIA.lista} paradas={dia.paradas} rodape={mais} />
      ) : (
        <div>
          <p className={estilos.vazio}>{dia.vazio}</p>
          {mais}
        </div>
      )}
      {dia.naoMarcados !== null ? (
        <p className={estilos.nota}>
          {dia.naoMarcados.texto}{' '}
          <a className={estilos.link} href={dia.naoMarcados.href}>
            {TEXTOS_DIA.marcarNaAgenda}
          </a>
        </p>
      ) : null}
      {jornada.aviso !== null ? (
        <p className={estilos.nota}>
          {jornada.aviso}
          {jornada.cadastrar !== null ? (
            <>
              {' '}
              <a className={estilos.link} href={jornada.cadastrar}>
                {TEXTOS_JORNADA.cadastrar}
              </a>
            </>
          ) : null}
        </p>
      ) : null}
      {jornada.minha !== null ? (
        <p className={estilos.minhaJornada}>
          <a href={jornada.minha}>{TEXTOS_JORNADA.minha}</a>
        </p>
      ) : null}
    </section>
  );
}
