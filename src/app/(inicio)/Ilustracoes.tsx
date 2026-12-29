import type { CSSProperties } from 'react';

import { formatarMoeda } from '@/lib/format';

import estilos from './inicio.module.css';

// Exemplos com dados fictícios (D-053 §5.1 e §5.2): imagens feitas de HTML, sem nada focável.

const HORAS = ['09:00', '10:00', '11:00', '12:00', '13:00'];
const EQUIPE = ['Ana', 'Davi', 'Nina'];

/** `inicio` em horas depois das 9h; `duracao` em horas; `coluna` é o índice em EQUIPE. */
const BLOCOS = [
  { coluna: 0, inicio: 0, duracao: 1, nome: 'Camila', servico: 'Escova', classe: '' },
  { coluna: 0, inicio: 2, duracao: 1.5, nome: 'Dora', servico: 'Tintura', classe: estilos.blocoCheio },
  { coluna: 1, inicio: 1, duracao: 0.75, nome: 'Rafael', servico: 'Barba', classe: estilos.blocoMarcado },
  { coluna: 1, inicio: 3, duracao: 1, nome: 'Téo', servico: 'Corte', classe: '' },
  { coluna: 2, inicio: 0.25, duracao: 0.75, nome: 'Lara', servico: 'Unhas', classe: '' },
  { coluna: 2, inicio: 2.5, duracao: 1, nome: 'Bia', servico: 'Manicure', classe: '' },
];

const medidas = (valores: Record<`--${string}`, number>) => valores as CSSProperties;

export function AgendaDeExemplo() {
  return (
    <div
      role="img"
      aria-label="Exemplo de agenda com nomes fictícios: terça, 12 de janeiro, com horários de Ana, Davi e Nina. A barba de Rafael com Davi, às 10:00, acabou de ser marcada."
      className={estilos.moldura}
    >
      <p className={estilos.tituloIlustracao}>Terça, 12 de janeiro</p>
      <div className={estilos.nomes}>
        {EQUIPE.map((nome) => (
          <span key={nome}>{nome}</span>
        ))}
      </div>
      <div className={estilos.grade}>
        {HORAS.map((hora, i) => (
          <div key={hora} className={estilos.linhaDaHora} style={medidas({ '--inicio': i })}>
            <span>{hora}</span>
          </div>
        ))}
        {BLOCOS.map((b) => (
          <div
            key={b.nome}
            className={`${estilos.bloco} ${b.classe}`}
            style={medidas({ '--inicio': b.inicio, '--duracao-horas': b.duracao, '--coluna': b.coluna })}
          >
            <strong>{b.nome}</strong>
            <span>{b.servico}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const DIAS = [
  { semana: 'Ter', dia: 12, classe: estilos.diaEscolhido },
  { semana: 'Qua', dia: 13, classe: '' },
  { semana: 'Qui', dia: 14, classe: '' },
  { semana: 'Sex', dia: 15, classe: '' },
  { semana: 'Sáb', dia: 16, classe: '' },
  { semana: 'Dom', dia: 17, classe: estilos.diaSemHorario },
  { semana: 'Seg', dia: 18, classe: estilos.diaSemHorario },
];

const HORARIOS = ['09:00', '09:30', '10:00', '10:30', '11:00', '14:00'];
const PRECO_DE_EXEMPLO_CENTAVOS = 4500;

export function EscolhaDeExemplo() {
  return (
    <div
      role="img"
      aria-label="Exemplo da escolha de horário: barba com Davi, terça, 12 de janeiro, às 10:00."
      className={estilos.moldura}
    >
      <p className={estilos.tituloIlustracao}>Barba com Davi</p>
      <p>45 min, {formatarMoeda(PRECO_DE_EXEMPLO_CENTAVOS)}</p>
      <div className={estilos.semana}>
        {DIAS.map((d) => (
          <div key={d.dia} className={d.classe}>
            <span>{d.semana}</span>
            <strong>{d.dia}</strong>
            <span>jan</span>
          </div>
        ))}
      </div>
      <div className={estilos.horarios}>
        {HORARIOS.map((h) => (
          <span key={h} className={h === '10:00' ? estilos.horarioEscolhido : undefined}>
            {h}
          </span>
        ))}
      </div>
    </div>
  );
}
