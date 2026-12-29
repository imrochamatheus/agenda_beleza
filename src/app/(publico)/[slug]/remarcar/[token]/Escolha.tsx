import type { ReactNode, Ref } from 'react';

import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { FaixaDeDias } from '@/components/ui/FaixaDeDias';
import { RoteiroDoDia } from '@/components/ui/RoteiroDoDia';
import type { ParadaDoRoteiro } from '@/components/ui/RoteiroDoDia';
import { formatarData, formatarHora, formatarLista } from '@/lib/format';
import { ANCORA_REMARCAR, hrefAlterar, hrefDaSemana, hrefFiltro } from '@/server/remarcacao-publica/passos';
import { TEXTOS_REMARCACAO as T } from '@/server/remarcacao-publica/tipos';
import type { ItemNaTela, TelaDe } from '@/server/remarcacao-publica/tipos';
import { camposOcultos } from '@/server/reserva-publica/passos';
import { MENSAGENS_AVISO, MENSAGENS_PASSO } from '@/server/reserva-publica/tipos';

import { FiltroDeProfissional } from '../../_componentes/FiltroDeProfissional';
import { CamposOcultos, GradesPorProfissional, rotuloDoDia } from '../../_componentes/Passos';
import salao from '../../_componentes/Salao.module.css';

import { propsDaReguaDeRemarcar, vazioSemDia } from './faixa';
import estilos from './Remarcar.module.css';

// Blocos de escolha da remarcação (D-058 web-design §4.1, §4.2, §4.7). Sem estado: os passos são GET.

const hora = (iso: string, fuso: string) => formatarHora(new Date(iso), fuso);

/** `h2` do bloco: destino de todos os links da página. */
function Titulo({ children, descrito }: { children: string; descrito?: string }) {
  return (
    <h2 id={ANCORA_REMARCAR} className={estilos.ancora} aria-describedby={descrito}>
      {children}
    </h2>
  );
}

/** "Alterar" de um item: o nome acessível diz qual ("Alterar Corte (14:00 com Davi)"). */
export function Alterar({ href, item, fuso }: { href: string; item: ItemNaTela; fuso: string }) {
  return (
    <a href={href} className={salao.alterar}>
      Alterar{' '}
      <span className="visualmente-oculto">
        {item.servicoNome} ({hora(item.inicioIso, fuso)} com {item.profissionalNome})
      </span>
    </a>
  );
}

export function parada(i: ItemNaTela, fuso: string, extra: Partial<ParadaDoRoteiro> = {}): ParadaDoRoteiro {
  return {
    chave: `item-${i.indice}`,
    hora: hora(i.inicioIso, fuso),
    servico: i.servicoNome,
    profissional: i.profissionalNome,
    detalhe: '',
    estado: 'escolhida',
    ...extra,
  };
}

export function LinkOutroDia({ base, data }: { base: string; data: string }) {
  return (
    <a href={hrefDaSemana(base, data)} className={estilos.link}>
      {T.outroDia}
    </a>
  );
}

export function EscolhaDoDia({ base, visao }: { base: string; visao: TelaDe<'dia'> }) {
  const vazio = vazioSemDia(visao.faixa, visao.servicos);
  return (
    <section className={salao.reserva} aria-labelledby={ANCORA_REMARCAR}>
      <Titulo>{T.mudarTitulo}</Titulo>
      <p>{T.mudarTexto}</p>
      <FaixaDeDias {...propsDaReguaDeRemarcar(base, visao.faixa, visao.servicos.length)} className={salao.faixaNoCartao} />
      <div className={salao.horarios}>
        <EmptyState nivelTitulo={3} titulo={vazio.titulo} descricao={<p>{vazio.texto}</p>} />
      </div>
    </section>
  );
}

function textoDoAviso(v: TelaDe<'servico'>): string | null {
  const servico = v.servicos[v.indice];
  if (v.aviso === null) return null;
  if (v.aviso === 'sem_selecao') return T.semSelecao(servico);
  if (v.aviso === 'horario_indisponivel' && v.horarioPerdidoIso !== null) {
    return MENSAGENS_PASSO.horarioPerdido(hora(v.horarioPerdidoIso, v.fuso), servico);
  }
  return MENSAGENS_AVISO[v.aviso];
}

function paradasDoPasso(base: string, v: TelaDe<'servico'>): ParadaDoRoteiro[] {
  const escolhidas = v.escolhidos.map((i) =>
    parada(i, v.fuso, { acoes: <Alterar href={hrefAlterar(base, v.consulta, i.indice)} item={i} fuso={v.fuso} /> }),
  );
  const abertas = [v.indice, ...v.pendentes]
    .sort((a, b) => a - b)
    .map((k): ParadaDoRoteiro => {
      const atual = k === v.indice;
      return {
        chave: `item-${k}`,
        hora: null,
        servico: v.servicos[k],
        detalhe: atual ? (v.alterando ? 'alterando' : 'escolhendo agora') : 'a escolher',
        estado: atual ? 'destaque' : 'pendente',
      };
    });
  return [...escolhidas, ...abertas];
}

const ID_INDICADOR = 'remarcar-indicador';

export function EscolhaDoHorario({ base, visao: v }: { base: string; visao: TelaDe<'servico'> }) {
  const varios = v.servicos.length > 1;
  const servico = v.servicos[v.indice];
  const atual = v.atual.itens[v.indice];
  const aviso = textoDoAviso(v);
  const filtros = [{ id: null, rotulo: `Todos (${v.opcoesDeFiltro.length})` }, ...v.opcoesDeFiltro.map((p) => ({ id: p.id, rotulo: p.nome }))].map(
    (o) => ({
      rotulo: o.rotulo,
      href: hrefFiltro(base, v.consulta, o.id, v.alterando ? v.indice : null),
      atual: o.id === v.filtro,
    }),
  );
  const horarios = (
    <>
      {varios ? (
        <RoteiroDoDia rotulo={T.rotuloNovoDia} titulo={rotuloDoDia(v.data)} paradas={paradasDoPasso(base, v)} />
      ) : (
        <h3>{rotuloDoDia(v.data)}</h3>
      )}
      <CamposOcultos campos={camposOcultos(v.consulta, v.indice)} />
      {v.vazio !== null ? (
        <EmptyState
          nivelTitulo={3}
          titulo={v.vazio === 'conflito' ? T.conflitoTitulo(servico) : T.vazioTitulo(servico)}
          descricao={<p>{v.vazio === 'conflito' ? T.conflitoTexto : T.vazioTexto}</p>}
        />
      ) : (
        <>
          <p>{T.frase(servico, formatarData(new Date(atual.inicioIso), v.fuso), hora(atual.inicioIso, v.fuso), atual.profissionalNome)}</p>
          {v.opcoesDeFiltro.length > 1 ? <FiltroDeProfissional opcoes={filtros} /> : null}
          <GradesPorProfissional
            profissionais={v.profissionais}
            fuso={v.fuso}
            name={`h${v.indice}`}
            preSelecionado={v.preSelecionado}
            nivel={4}
          />
          <div className={estilos.enviar}>
            <Button type="submit">{v.pendentes.length === 0 ? T.conferir : T.continuar}</Button>
          </div>
        </>
      )}
    </>
  );
  return (
    <form method="get" action={base} className={salao.reserva}>
      {varios ? (
        <p id={ID_INDICADOR} className={salao.indicador}>
          {MENSAGENS_PASSO.indicador(v.indice + 1, v.servicos.length)}
        </p>
      ) : null}
      <Titulo descrito={varios ? ID_INDICADOR : undefined}>{T.mudarTitulo}</Titulo>
      {aviso ? <Alert variante="aviso">{aviso}</Alert> : null}
      {v.faixa !== null ? (
        <>
          <p>{T.mudarTexto}</p>
          <FaixaDeDias {...propsDaReguaDeRemarcar(base, v.faixa, v.servicos.length)} className={salao.faixaNoCartao} />
          <div className={salao.horarios}>{horarios}</div>
        </>
      ) : (
        <>
          {horarios}
          <LinkOutroDia base={base} data={v.data} />
        </>
      )}
    </form>
  );
}

/** Horário tomado entre a escolha e o envio. O formulário é GET: leva de volta à conferência. */
export function Reescolha({ base, visao: v, foco }: { base: string; visao: TelaDe<'reescolha'>; foco: Ref<HTMLDivElement> }) {
  const varios = v.itens.length > 1;
  const mensagem = varios
    ? T.reescolhaVarios(formatarLista(v.itens.map((i) => `${i.servicoNome} (${hora(i.horarioAnteriorIso, v.fuso)})`)))
    : T.reescolhaUm(hora(v.itens[0].horarioAnteriorIso, v.fuso), v.itens[0].servicoNome, v.itens[0].profissionalAnteriorNome);
  const paradas = [
    ...v.mantidos.map((i) => ({ inicio: i.inicioIso, parada: parada(i, v.fuso) })),
    ...v.itens.map((i) => ({
      inicio: i.horarioAnteriorIso,
      parada: { chave: `item-${i.indice}`, hora: null, servico: i.servicoNome, detalhe: 'escolha um novo horário abaixo', estado: 'destaque' } as ParadaDoRoteiro,
    })),
  ]
    .sort((a, b) => a.inicio.localeCompare(b.inicio))
    .map((x) => x.parada);
  const comHorario = v.itens.some((i) => i.profissionais.some((p) => p.horarios.length > 0));
  const blocos: ReactNode = v.itens.map((i) => (
    <div key={i.indice} className={salao.blocoReescolha}>
      {varios ? <h3>{T.reescolhaBloco(i.servicoNome)}</h3> : null}
      {i.profissionais.some((p) => p.horarios.length > 0) ? (
        <GradesPorProfissional profissionais={i.profissionais} fuso={v.fuso} name={`h${i.indice}`} preSelecionado={null} nivel={varios ? 4 : 3} />
      ) : (
        <EmptyState
          nivelTitulo={3}
          titulo={T.reescolhaSemHorarioTitulo(i.servicoNome)}
          descricao={<p>{T.reescolhaSemHorarioTexto}</p>}
          acao={<LinkOutroDia base={base} data={v.data} />}
        />
      )}
    </div>
  ));
  return (
    <form method="get" action={base} className={salao.reserva}>
      <div ref={foco} tabIndex={-1} className={estilos.topo}>
        <Titulo>{T.reescolhaTitulo}</Titulo>
        <Alert variante="aviso">{mensagem}</Alert>
      </div>
      <CamposOcultos campos={camposOcultos(v.consulta, v.itens[0].indice)} />
      {v.mantidos.length + v.itens.length > 1 ? (
        <RoteiroDoDia rotulo={T.rotuloNovoDia} titulo={rotuloDoDia(v.data)} paradas={paradas} />
      ) : null}
      {blocos}
      {comHorario ? (
        <>
          <div className={estilos.enviar}>
            <Button type="submit">{T.conferir}</Button>
          </div>
          <LinkOutroDia base={base} data={v.data} />
        </>
      ) : null}
    </form>
  );
}
