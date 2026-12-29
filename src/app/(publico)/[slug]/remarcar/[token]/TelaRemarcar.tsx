'use client';

import { Fragment, useActionState, useEffect, useRef, type ReactNode, type Ref } from 'react';

import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { RoteiroDoDia } from '@/components/ui/RoteiroDoDia';
import { formatarHora, formatarTelefone } from '@/lib/format';
import { ANCORA_REMARCAR, hrefAlterar } from '@/server/remarcacao-publica/passos';
import { CAMPOS_REMARCACAO, TEXTO_CONFIRMACAO, TEXTOS_REMARCACAO as T } from '@/server/remarcacao-publica/tipos';
import type { DiaNaTela, TelaDe, VisaoRemarcacao } from '@/server/remarcacao-publica/tipos';

import { rotuloDoDia } from '../../_componentes/Passos';
import salao from '../../_componentes/Salao.module.css';

import { Alterar, EscolhaDoDia, EscolhaDoHorario, LinkOutroDia, parada, Reescolha } from './Escolha';
import type { AcaoRemarcar } from './formulario';
import estilos from './Remarcar.module.css';

/** Intervalo entre serviços a partir do qual a tela lembra que dá para sair do salão (D-050). */
const INTERVALO_LONGO_MS = 30 * 60_000;

/** Um agendamento gravado, com início e fim. */
function Agendamento({ dia, fuso, rotulo }: { dia: DiaNaTela; fuso: string; rotulo: string }) {
  return (
    <div className={salao.reserva}>
      <RoteiroDoDia
        rotulo={rotulo}
        titulo={rotuloDoDia(dia.data)}
        nivelTitulo={2}
        paradas={dia.itens.map((i) => parada(i, fuso, { fim: formatarHora(new Date(i.fimIso), fuso) }))}
      />
    </div>
  );
}

function Contato({ telefone }: { telefone: string | null }) {
  if (telefone === null) return <p className={estilos.contato}>{T.contato}.</p>;
  const formatado = formatarTelefone(telefone);
  return (
    <p className={estilos.contato}>
      {T.contato}:{' '}
      <a href={`tel:${telefone}`} aria-label={T.ligarPara(formatado)} className={estilos.telefone}>
        {formatado}
      </a>
      .
    </p>
  );
}

/** Título da tela e, se houver, o aviso: recebe o foco depois de um envio. */
function Topo({ titulo, foco, children }: { titulo: string; foco: Ref<HTMLDivElement>; children?: ReactNode }) {
  return (
    <div ref={foco} tabIndex={-1} className={estilos.topo}>
      <h1>{titulo}</h1>
      {children}
    </div>
  );
}

const avisoDeMudanca = (mudou: boolean) => (mudou ? <Alert variante="aviso">{T.mudou}</Alert> : null);

function Conferencia({
  visao: v,
  base,
  slug,
  token,
  enviar,
  pendente,
  foco,
}: {
  visao: TelaDe<'conferencia'>;
  base: string;
  slug: string;
  token: string;
  enviar: (fd: FormData) => void;
  pendente: boolean;
  foco: Ref<HTMLDivElement>;
}) {
  const varios = v.novo.itens.length > 1;
  return (
    <section className={salao.reserva} aria-labelledby={ANCORA_REMARCAR}>
      <div ref={foco} tabIndex={-1} className={estilos.topo}>
        <h2 id={ANCORA_REMARCAR} className={estilos.ancora}>
          {T.confiraTitulo}
        </h2>
        {v.igual ? <Alert variante="info">{T.igual}</Alert> : null}
      </div>
      <div className={estilos.mudanca}>
        <div className={estilos.antes}>
          <RoteiroDoDia
            rotulo={T.rotuloAtual}
            titulo={T.antes(rotuloDoDia(v.atual.data))}
            paradas={v.atual.itens.map((i) => parada(i, v.fuso, { estado: 'pendente' }))}
          />
        </div>
        <div className={estilos.depois}>
          <RoteiroDoDia
            rotulo={T.rotuloNovo}
            titulo={T.depois(rotuloDoDia(v.novo.data))}
            paradas={v.novo.itens.map((i) =>
              parada(i, v.fuso, {
                etiquetas: varios && i.igual ? [{ texto: T.semMudancaNoItem, variante: 'neutra' }] : undefined,
                acoes: <Alterar href={hrefAlterar(base, v.consulta, i.indice)} item={i} fuso={v.fuso} />,
              }),
            )}
          />
        </div>
      </div>
      {v.igual ? null : (
        <>
          <p>{T.soMudaDepois}</p>
          <form action={enviar} className={estilos.enviar}>
            <input type="hidden" name={CAMPOS_REMARCACAO.slug} value={slug} />
            <input type="hidden" name={CAMPOS_REMARCACAO.token} value={token} />
            <input type="hidden" name={CAMPOS_REMARCACAO.revisao} value={v.envio.revisao} />
            {v.envio.itens.map((i, k) => (
              <Fragment key={i.itemId}>
                <input type="hidden" name={`i${k}`} value={i.itemId} />
                <input type="hidden" name={`h${k}`} value={i.valor} />
              </Fragment>
            ))}
            <Button type="submit" ocupado={pendente} rotuloOcupado={T.confirmando}>
              {T.confirmar}
            </Button>
          </form>
        </>
      )}
      <ul className={salao.navegacao}>
        <li>
          <LinkOutroDia base={base} data={v.novo.data} />
        </li>
        <li>
          <a href={base} className={estilos.link}>
            {T.manter}
          </a>
        </li>
      </ul>
    </section>
  );
}

const temIntervaloLongo = (d: DiaNaTela) =>
  d.itens.some((i, k) => k > 0 && Date.parse(i.inicioIso) - Date.parse(d.itens[k - 1].fimIso) >= INTERVALO_LONGO_MS);

export type TelaRemarcarProps = {
  acao: AcaoRemarcar;
  /** Caminho da página, sem parâmetros; '' quando o link não vale. */
  base: string;
  slug: string;
  token: string;
  /** Visão do GET; a resposta do envio prevalece sobre ela. */
  visao: VisaoRemarcacao;
};

/**
 * Remarcar pelo link (D-058). Um único `useActionState`, com o mesmo renderizador para a página e para a resposta
 * do envio (também sem JavaScript).
 */
export function TelaRemarcar({ acao, base, slug, token, visao: daPagina }: TelaRemarcarProps) {
  const [estado, enviar, pendente] = useActionState(acao, null);
  const foco = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (estado !== null) foco.current?.focus();
  }, [estado]);

  const v = estado ?? daPagina;
  switch (v.tela) {
    case 'invalido':
      return (
        <div className={`${estilos.tela} ${estilos.recado}`}>
          <Topo titulo={T.invalidoTitulo} foco={foco}>
            <Alert variante="erro">{T.invalido}</Alert>
          </Topo>
          <p>{T.invalidoAjuda}</p>
        </div>
      );
    case 'limitado':
      return (
        <div className={`${estilos.tela} ${estilos.recado}`}>
          <Topo titulo={T.limitadoTitulo} foco={foco}>
            <Alert variante="aviso">{T.limitado}</Alert>
          </Topo>
        </div>
      );
    case 'falha':
      return (
        <div className={estilos.tela}>
          <Topo titulo={T.titulo} foco={foco}>
            <Alert variante="erro">{T.falha}</Alert>
          </Topo>
        </div>
      );
    case 'so_consulta':
      return (
        <div className={estilos.tela}>
          <Topo titulo={T.titulo} foco={foco}>
            {avisoDeMudanca(v.mudou)}
          </Topo>
          <Agendamento dia={v.atual} fuso={v.fuso} rotulo={T.rotuloAtual} />
          <p>{T.soConsulta[v.causa]}</p>
          {v.telefone === null ? null : (
            <a href={`tel:${v.telefone}`} className={estilos.ligar}>
              {T.ligarPara(formatarTelefone(v.telefone))}
            </a>
          )}
        </div>
      );
    case 'sucesso':
      return (
        <div className={estilos.tela}>
          <Topo titulo={TEXTO_CONFIRMACAO} foco={foco}>
            <Alert variante="sucesso">{T.remarcado}</Alert>
          </Topo>
          <Agendamento dia={v.atual} fuso={v.fuso} rotulo={T.rotuloSucesso} />
          {temIntervaloLongo(v.atual) ? <p>{T.entreServicos}</p> : null}
          <p>{T.agendaAtualizada}</p>
          <Contato telefone={v.telefone} />
        </div>
      );
    case 'conferencia':
      return (
        <div className={estilos.tela}>
          <h1>{T.titulo}</h1>
          <Conferencia visao={v} base={base} slug={slug} token={token} enviar={enviar} pendente={pendente} foco={foco} />
          <Contato telefone={v.telefone} />
        </div>
      );
    case 'reescolha':
      return (
        <div className={estilos.tela}>
          <h1>{T.titulo}</h1>
          <Reescolha visao={v} base={base} foco={foco} />
          <Contato telefone={v.telefone} />
        </div>
      );
    default:
      return (
        <div className={estilos.tela}>
          <Topo titulo={T.titulo} foco={foco}>
            {v.tela === 'dia' ? avisoDeMudanca(v.mudou) : null}
          </Topo>
          <Agendamento dia={v.atual} fuso={v.fuso} rotulo={T.rotuloAtual} />
          {v.tela === 'dia' ? <EscolhaDoDia base={base} visao={v} /> : <EscolhaDoHorario base={base} visao={v} />}
          <Contato telefone={v.telefone} />
        </div>
      );
  }
}
