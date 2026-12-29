import { ROTAS } from '@/config/navegacao';
import { diaDaSemana } from '@/domain/disponibilidade';
import { formatarData, formatarDiaDaSemana, formatarHora } from '@/lib/format';
import type { DadosDoAviso, ItemDoAviso } from '@/server/repos/remarcacao-cliente';
import { partesLocais } from '@/server/tempo/fuso';

// E-mail ao gestor (D-058 RN-19, web-design §8). Puro: sem nome, telefone nem link da pessoa.

const umaLinha = (texto: string): string => texto.replace(/[\r\n\t]+/g, ' ');

const dia = (instante: Date, fuso: string): string =>
  `${formatarDiaDaSemana(diaDaSemana(partesLocais(instante, fuso).data))}, ${formatarData(instante, fuso)}`;

function bloco(rotulo: string, itens: readonly ItemDoAviso[], fuso: string): string[] {
  return [
    `${rotulo}: ${dia(itens[0].inicio, fuso)}`,
    ...itens.map(
      (i) => `${formatarHora(i.inicio, fuso)} a ${formatarHora(i.fim, fuso)}, ${umaLinha(i.servicoNome)} com ${umaLinha(i.profissionalNome)}`,
    ),
  ];
}

export function montarEmailDeRemarcacao(d: DadosDoAviso & { gestor: { nome: string } }, appUrl: string): { assunto: string; texto: string } {
  const novo = d.depois[0].inicio;
  return {
    assunto: `Horário remarcado: agora é ${formatarData(novo, d.fuso)} às ${formatarHora(novo, d.fuso)}`,
    texto: [
      `Olá, ${umaLinha(d.gestor.nome)}!`,
      '',
      `Um agendamento do salão "${umaLinha(d.salaoNome)}" foi remarcado pelo link.`,
      '',
      ...bloco('Antes', d.antes, d.fuso),
      '',
      ...bloco('Depois', d.depois, d.fuso),
      '',
      'A agenda já está atualizada. Veja a reserva no painel:',
      '',
      `${appUrl.replace(/\/+$/, '')}${ROTAS.agendaReserva(d.reservaId)}`,
      '',
    ].join('\n'),
  };
}
