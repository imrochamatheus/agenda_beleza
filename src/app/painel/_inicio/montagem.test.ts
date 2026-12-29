import { describe, expect, it } from 'vitest';

import { AGORA, demonstrar, NOMES_DAS_VISTAS, ROTAS_DEMONSTRACAO } from '@/app/dev/painel/demonstracao';
import type { Vista } from '@/app/dev/painel/demonstracao';
import { decidirEstadoEfetivo, TABELA_CAPACIDADES } from '@/domain/assinatura';
import type { SituacaoOperacional } from '@/domain/assinatura';
import { TEXTO_CLIENTE_REMOVIDA } from '@/server/clientes/tipos';
import { montarVista } from '@/server/agenda/montagem';
import type { BlocoDaAgenda, StatusAgenda } from '@/server/agenda/tipos';
import type { DadosDoInicio } from '@/server/painel/leitura';
import { montarSemana } from '@/server/semana/montagem';

import { montarInicio } from './montagem';
import type { ModeloDoInicio } from './montagem';

// D-054: montagem pura do modelo da tela inicial (CA-1 a CA-14, CA-17, CA-18, CA-21; textos do web-design §6).

const montar = (d: DadosDoInicio, appUrl: string | undefined = 'https://agenda.exemplo.com.br'): ModeloDoInicio =>
  montarInicio(d, { nomeUsuario: 'Helena', appUrl, rotas: ROTAS_DEMONSTRACAO });
const vista = (v: Vista): ModeloDoInicio => {
  const { dados, nomeUsuario, appUrl } = demonstrar(v);
  return montarInicio(dados, { nomeUsuario, appUrl, rotas: ROTAS_DEMONSTRACAO });
};

const SP = 'America/Sao_Paulo';
const minutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
/** Instante de 28/12/2026 (+ dias) em São Paulo (UTC−3). */
const as = (hhmm: string, dias = 0) => new Date(Date.UTC(2026, 11, 28 + dias, 3, minutos(hhmm)));

type Dado = { de: Date; ate: Date; status?: StatusAgenda; prof?: string; id?: string; encaixe?: boolean; cliente?: string | null };
let contador = 0;
const bloco = (d: Dado): BlocoDaAgenda => ({
  itemId: d.id ?? `i${(contador += 1)}`,
  reservaId: 'r',
  profissionalId: d.prof ?? 'ana',
  inicio: d.de,
  fim: d.ate,
  status: d.status ?? 'confirmado',
  origem: 'publico',
  encaixe: d.encaixe ?? false,
  clienteNome: d.cliente === undefined ? 'Maria' : d.cliente,
  servicoNome: 'Escova',
  precoCentavos: 5000,
  duracaoMin: 30,
  temFalhaDeMensagem: false,
  posicao: null,
});

function dados(
  blocos: BlocoDaAgenda[],
  o: { truncada?: boolean; fechado?: boolean; bloqueios?: { de: Date; ate: Date; motivo: string | null }[]; fuso?: string; agora?: Date } = {},
): DadosDoInicio {
  const base = demonstrar('completo').dados;
  const dia = { ano: 2026, mes: 12, dia: 28 };
  return {
    ...base,
    agora: o.agora ?? AGORA,
    vista: montarVista({
      data: dia,
      visao: 'dia',
      fuso: o.fuso ?? SP,
      hoje: dia,
      profissionais: [
        { id: 'ana', nome: 'Ana', ativo: true },
        { id: 'bia', nome: 'Bia', ativo: true },
      ],
      filtro: null,
      colunaSempre: false,
      comOpcoes: true,
      blocos,
      bloqueios: (o.bloqueios ?? []).map((b, i) => ({ id: `b${i}`, profissionalId: null, inicio: b.de, fim: b.ate, motivo: b.motivo })),
      jornadas: new Map(),
      funcionamento: o.fechado ? { definido: true, semana: montarSemana([]) } : { definido: false },
      truncada: o.truncada ?? false,
    }),
  };
}
const muitos = (n: number, de = '11:00') =>
  Array.from({ length: n }, (_, i) => bloco({ de: new Date(as(de).getTime() + i * 60_000), ate: new Date(as(de).getTime() + (i + 1) * 60_000) }));

describe('lista de próximos (RN-6 a RN-9)', () => {
  it('CA-8: seis status → dois na lista, total 5, um não marcado', () => {
    const { dia } = montar(
      dados([
        bloco({ id: 'futuro', de: as('14:00'), ate: as('15:00') }),
        bloco({ id: 'agora', de: as('10:00'), ate: as('11:00') }),
        bloco({ id: 'passou', de: as('08:00'), ate: as('08:30') }),
        bloco({ id: 'feito', de: as('08:30'), ate: as('09:00'), status: 'concluido' }),
        bloco({ id: 'faltou', de: as('09:00'), ate: as('09:30'), status: 'nao_compareceu' }),
        bloco({ id: 'cancelado', de: as('16:00'), ate: as('17:00'), status: 'cancelado' }),
      ]),
    );
    expect(dia.paradas.map((p) => p.chave)).toEqual(['agora', 'futuro']);
    expect(dia.data).toBe('Segunda-feira, 28/12/2026');
    expect(dia.total).toBe('5 atendimentos');
    expect(dia.naoMarcados).toEqual({
      texto: '1 atendimento já terminou. Falta marcar como concluído ou não compareceu.',
      href: '/dev/agenda?data=2026-12-28&visao=dia',
    });
    expect(dia.vazio).toBeNull();
    expect(dia.mais).toBeNull();
  });

  it('quem termina exatamente agora já passou; quem começa exatamente agora está em andamento', () => {
    const { dia } = montar(
      dados([bloco({ id: 'fim', de: as('10:00'), ate: AGORA }), bloco({ id: 'inicio', de: AGORA, ate: as('11:00') })]),
    );
    expect(dia.paradas.map((p) => [p.chave, p.etiquetas?.map((e) => e.texto)])).toEqual([['inicio', ['Em andamento']]]);
    expect(dia.naoMarcados?.texto).toMatch(/^1 atendimento já terminou/);
  });

  it('CA-9: 8 sem "Mais"; 9 e 12 com o plural certo, sempre com 8 na lista', () => {
    expect(montar(dados(muitos(8))).dia).toMatchObject({ mais: null, total: '8 atendimentos' });
    const nove = montar(dados(muitos(9))).dia;
    expect(nove.paradas).toHaveLength(8);
    expect(nove.mais).toEqual({ rotulo: 'Mais 1 atendimento hoje', href: '/dev/agenda?data=2026-12-28&visao=dia' });
    expect(montar(dados(muitos(12))).dia.mais?.rotulo).toBe('Mais 4 atendimentos hoje');
    expect(montar(dados(muitos(1))).dia.total).toBe('1 atendimento');
  });

  it('truncada: "pelo menos", sem "Mais N" e nunca "Nenhum outro"', () => {
    const passados = [0, 1].map((i) => bloco({ de: as(`0${i + 7}:00`), ate: as(`0${i + 7}:30`) }));
    const com = montar(dados([...passados, ...muitos(10)], { truncada: true })).dia;
    expect(com.total).toBe('pelo menos 12 atendimentos');
    expect(com.mais).toEqual({ rotulo: 'Ver todos na agenda de hoje', href: '/dev/agenda?data=2026-12-28&visao=dia' });
    expect(com.naoMarcados?.texto).toBe('Pelo menos 2 atendimentos já terminaram. Falta marcar como concluído ou não compareceu.');
    const sem = montar(dados(passados, { truncada: true })).dia;
    expect(sem.vazio).toBe('Há mais atendimentos do que esta página mostra.');
    expect(sem.mais?.rotulo).toBe('Ver todos na agenda de hoje');
    const soCancelados = montar(dados([bloco({ de: as('08:00'), ate: as('09:00'), status: 'cancelado' })], { truncada: true })).dia;
    expect(soCancelados.total).toBeNull();
    expect(soCancelados.vazio).toBe('Há mais atendimentos do que esta página mostra.');
  });

  it('parada: hora, cliente, serviço, profissional (com inativo), etiquetas na ordem e link com âncora', () => {
    const { paradas } = vista('pronto').dia;
    expect(paradas[0]).toEqual({
      chave: 'demo-r1-i1',
      hora: '10:00',
      fim: '11:00',
      cliente: 'Maria Souza',
      href: '/dev/agenda?reserva=demo-r1#item-demo-r1-i1',
      servico: 'Corte feminino',
      profissional: 'Ana',
      detalhe: '',
      estado: 'escolhida',
      etiquetas: [{ texto: 'Em andamento', variante: 'confirmado' }],
    });
    expect(paradas[1].etiquetas).toEqual([{ texto: 'Falha ao enviar mensagem', variante: 'falha' }]);
    expect(paradas[2].etiquetas).toEqual([{ texto: 'Encaixe', variante: 'encaixe' }]);
    expect(paradas[3].cliente).toBe(TEXTO_CLIENTE_REMOVIDA);
    expect(paradas[4].profissional).toBe('Carla (inativo)');
    expect(vista('longo').dia.paradas[0].etiquetas?.map((e) => e.texto)).toEqual(['Em andamento', 'Encaixe', 'Falha ao enviar mensagem']);
  });

  it('mesma hora: por nome do profissional, depois id; recorte ao dia (ontem → 00:00, meia-noite → 24:00)', () => {
    const mesma = montar(
      dados([
        bloco({ id: 'b2', prof: 'bia', de: as('11:00'), ate: as('12:00') }),
        bloco({ id: 'a2', de: as('11:00'), ate: as('12:00') }),
        bloco({ id: 'a1', de: as('11:00'), ate: as('12:00') }),
      ]),
    );
    expect(mesma.dia.paradas.map((p) => p.chave)).toEqual(['a1', 'a2', 'b2']);
    const virada = montar(
      dados([bloco({ de: as('23:30', -1), ate: as('00:30') }), bloco({ de: as('23:00'), ate: as('00:00', 1) })], { agora: as('00:10') }),
    );
    expect(virada.dia.paradas.map((p) => [p.hora, p.fim])).toEqual([['00:00', '00:30'], ['23:00', '24:00']]);
  });

  it('CA-11: o dia e as horas são do fuso do salão', () => {
    const d = dados([bloco({ de: new Date('2026-12-28T15:00:00Z'), ate: new Date('2026-12-28T16:00:00Z') })], { fuso: 'America/Manaus' });
    expect(montar(d).dia.paradas[0]).toMatchObject({ hora: '11:00', fim: '12:00' });
  });
});

describe('CA-10: estados sem próximos e condições do dia', () => {
  it('um só texto no lugar da lista, na precedência da RN-10', () => {
    const passado = bloco({ de: as('08:00'), ate: as('09:00'), status: 'concluido' });
    const cancelado = bloco({ de: as('14:00'), ate: as('15:00'), status: 'cancelado' });
    const caso = (b: BlocoDaAgenda[], fechado: boolean) => {
      const { vazio, condicoes, total } = montar(dados(b, { fechado })).dia;
      return { vazio, condicoes, total };
    };
    const CONDICAO = 'O salão não abre hoje pelo horário de funcionamento.';
    expect(caso([], false)).toEqual({ vazio: 'Nenhum atendimento hoje.', condicoes: [], total: null });
    expect(caso([cancelado], false)).toEqual({ vazio: 'Nenhum atendimento hoje.', condicoes: [], total: null });
    expect(caso([], true)).toEqual({ vazio: 'O salão não abre hoje.', condicoes: [], total: null });
    expect(caso([passado], false)).toEqual({ vazio: 'Nenhum outro atendimento hoje.', condicoes: [], total: '1 atendimento' });
    expect(caso([passado], true)).toEqual({ vazio: 'Nenhum outro atendimento hoje.', condicoes: [CONDICAO], total: '1 atendimento' });
  });

  it('RN-11: fechado com encaixe mostra a lista, a condição e o bloqueio', () => {
    const { dia } = vista('fechado-encaixe');
    expect(dia.paradas).toHaveLength(1);
    expect(dia.vazio).toBeNull();
    expect(dia.condicoes).toEqual([
      'O salão não abre hoje pelo horário de funcionamento.',
      'Salão bloqueado 14:00–16:00: dedetização.',
    ]);
  });

  it('RN-12: bloqueio com e sem motivo, dia inteiro, recortado ao dia e sem pontuação dobrada, mesmo sem coluna', () => {
    const { dia } = montar(
      dados([], {
        bloqueios: [
          { de: as('00:00'), ate: as('00:00', 1), motivo: 'feriado' },
          { de: as('00:00', -1), ate: as('00:00', 2), motivo: null },
          { de: as('22:00'), ate: as('03:00', 1), motivo: '  ' },
          { de: as('23:00'), ate: as('23:30'), motivo: 'Vamos fechar!' },
        ],
      }),
    );
    expect(dia.condicoes).toEqual([
      'Salão bloqueado o dia inteiro.',
      'Salão bloqueado o dia inteiro: feriado.',
      'Salão bloqueado 22:00–24:00.',
      'Salão bloqueado 23:00–23:30: Vamos fechar!',
    ]);
    expect(dia.vazio).toBe('Nenhum atendimento hoje.');
  });
});

describe('passos essenciais e opcionais (RN-16 a RN-21)', () => {
  it('CA-1: salão novo', () => {
    const m = vista('novo');
    expect(m.saudacao).toBe('Olá, Helena');
    expect(m.passos).toEqual({
      progresso: '0 de 4 passos prontos',
      itens: [
        {
          chave: 'assinatura',
          titulo: 'Informar o meio de pagamento',
          estado: 'atual',
          texto: 'Comece os 30 dias grátis. A cobrança só vem depois do teste. As reservas abrem quando a assinatura é ativada.',
          acao: { rotulo: 'Ir para Assinatura', href: '/painel/assinatura' },
        },
        {
          chave: 'profissional',
          titulo: 'Cadastrar quem atende',
          estado: 'pendente',
          texto: null,
          acao: { rotulo: 'Ir para Profissionais', href: '/painel/profissionais' },
        },
        { chave: 'servico', titulo: 'Cadastrar um serviço', estado: 'pendente', texto: null, acao: { rotulo: 'Ir para Serviços', href: '/painel/servicos' } },
        { chave: 'jornada', titulo: 'Definir a jornada', estado: 'pendente', texto: null, acao: { rotulo: 'Ir para Profissionais', href: '/painel/profissionais' } },
      ],
    });
    expect(m.opcionais).toEqual([]);
    expect(m.dia.acoes.novaReserva).toBeNull();
    expect(m.pagina!.frase).toBe('A página está no ar, mas mostra “Agendamento indisponível”.');
  });

  const passo = (v: Vista, chave: string) => vista(v).passos!.itens.find((p) => p.chave === chave)!;

  it('CA-3 a CA-5: a causa vai no texto e o destino resolve a causa', () => {
    expect(passo('causa-servico', 'servico')).toMatchObject({
      estado: 'atual',
      texto: 'Nenhum serviço ativo tem um profissional ativo vinculado. Abra o serviço e marque quem faz.',
      acao: { rotulo: 'Ir para Serviços' },
    });
    expect(passo('causa-jornada', 'jornada')).toMatchObject({
      estado: 'atual',
      texto: 'Quem já tem jornada não faz nenhum dos serviços oferecidos. Defina a jornada de quem faz.',
      acao: { rotulo: 'Definir jornada', href: '/painel/profissionais/demo-ana/jornada' },
    });
    expect(passo('causa-funcionamento', 'jornada')).toMatchObject({
      estado: 'atual',
      texto: 'A jornada cadastrada fica fora do horário de funcionamento do salão.',
      acao: { rotulo: 'Rever funcionamento', href: '/painel/configuracoes/funcionamento' },
    });
    // Um candidato, no passo ainda não atual: o destino é a jornada dele, sem texto.
    expect(passo('meio', 'jornada')).toMatchObject({ estado: 'pendente', texto: null, acao: { href: '/painel/profissionais/demo-ana/jornada' } });
    expect(vista('meio').passos!.itens.map((p) => p.estado)).toEqual(['feito', 'feito', 'atual', 'pendente']);
  });

  it('com o pagamento informado e cadastros por fazer: a página ainda não oferece horários', () => {
    const m = vista('meio');
    expect(m.pagina!.frase).toBe('A página está no ar, mas ainda não oferece horários. Cadastre quem atende, os serviços e a jornada para abrir as reservas.');
    expect(m.dia.acoes.novaReserva).toEqual({ href: '/dev/reserva-nova?data=2026-12-28', primaria: false });
  });

  it('com o pagamento informado, o passo atual é cadastrar quem atende, com a explicação', () => {
    const { dados: novo } = demonstrar('novo');
    const passos = novo.gestor!.passos!;
    const essenciais = passos.essenciais.map((p) => ({ ...p, feito: p.chave === 'assinatura' }));
    const m = montar({ ...novo, gestor: { ...novo.gestor!, passos: { ...passos, essenciais } } });
    expect(m.passos!.progresso).toBe('1 de 4 passos prontos');
    expect(m.passos!.itens[1]).toMatchObject({
      chave: 'profissional',
      estado: 'atual',
      texto: 'Se você também atende, use “Eu também atendo” na página de profissionais.',
    });
  });

  it('sem assinatura e com os três cadastros: 3 de 4, pagamento atual, página indisponível e sem opcionais', () => {
    const { dados: pronto } = demonstrar('pronto');
    const estado = decidirEstadoEfetivo({ suspensoManualEm: null, assinatura: null }, AGORA);
    const passos = pronto.gestor!.passos!;
    const essenciais = passos.essenciais.map((p) => ({ ...p, feito: p.chave !== 'assinatura' }));
    const m = montar({ ...pronto, estado, gestor: { ...pronto.gestor!, passos: { ...passos, essenciais } } });
    expect(m.passos!.progresso).toBe('3 de 4 passos prontos');
    expect(m.passos!.itens.map((p) => p.estado)).toEqual(['atual', 'feito', 'feito', 'feito']);
    expect(m.passos!.itens[0].titulo).toBe('Informar o meio de pagamento');
    expect(m.passos!.itens[0].texto).toBe('Comece os 30 dias grátis. A cobrança só vem depois do teste. As reservas abrem quando a assinatura é ativada.');
    expect(m.pagina!.frase).toBe('A página está no ar, mas mostra “Agendamento indisponível”.');
    expect(m.opcionais).toEqual([]);
    expect(m.dia.acoes.novaReserva).toBeNull();
  });

  it('CA-6: prontos com opcionais; completo sem nada', () => {
    const pronto = vista('pronto');
    expect(pronto.passos).toBeNull();
    expect(pronto.opcionais).toEqual([
      { chave: 'perfil', rotulo: 'Completar o perfil', href: '/painel/configuracoes/perfil', apoio: 'Falta: endereço e telefone ou WhatsApp.' },
      {
        chave: 'funcionamento',
        rotulo: 'Informar o horário de funcionamento',
        href: '/painel/configuracoes/funcionamento',
        apoio: 'Aparece na página e limita os horários oferecidos.',
      },
      { chave: 'fotos', rotulo: 'Adicionar fotos', href: '/painel/configuracoes/fotos', apoio: 'A página ainda não tem fotos.' },
    ]);
    expect(pronto.dia.acoes.novaReserva!.primaria).toBe(true);
    const completo = vista('completo');
    expect([completo.passos, completo.opcionais]).toEqual([null, []]);
  });

  it('CA-7: por situação, "Nova reserva", passos e frase seguem a tabela de capacidades', () => {
    for (const situacao of Object.keys(TABELA_CAPACIDADES) as SituacaoOperacional[]) {
      const base = demonstrar('pendente').dados;
      const estado = { ...base.estado!, estado: situacao, capacidades: { ...TABELA_CAPACIDADES[situacao] } };
      const pendencias = situacao === 'pendente' ? base.gestor!.passos! : demonstrar('completo').dados.gestor!.passos!;
      const m = montar({ ...base, estado, gestor: { ...base.gestor!, passos: pendencias } });
      const { agendar } = TABELA_CAPACIDADES[situacao];
      expect(m.dia.acoes.novaReserva !== null, situacao).toBe(agendar);
      expect(m.passos !== null, situacao).toBe(situacao === 'pendente');
      expect(m.pagina!.frase, situacao).toBe(
        agendar
          ? 'A página está aberta para reservas. Envie este endereço às suas clientes.'
          : 'A página está no ar, mas mostra “Agendamento indisponível”.',
      );
    }
    const pendente = vista('pendente').passos!;
    expect(pendente.progresso).toBe('3 de 4 passos prontos');
    expect(pendente.itens[0]).toEqual({
      chave: 'assinatura',
      titulo: 'Informar o meio de pagamento',
      estado: 'atual',
      texto: 'O agendamento abre quando a assinatura é ativada.',
      acao: { rotulo: 'Ir para Assinatura', href: '/painel/assinatura' },
    });
  });

  it('RN-21: sem `configurar`, nem com pendência aparecem passos ou opcionais', () => {
    const novo = demonstrar('novo').dados;
    const estado = decidirEstadoEfetivo({ suspensoManualEm: AGORA, assinatura: null }, AGORA);
    const m = montar({ ...novo, estado });
    expect([m.passos, m.opcionais, m.dia.acoes.novaReserva]).toEqual([null, [], null]);
    expect(m.pagina!.frase).toContain('Agendamento indisponível');
  });
});

describe('página do salão e falhas (RN-22, RN-24, RN-25)', () => {
  it('CA-18: absoluto com "Copiar link"; APP_URL inválida → relativo sem botão', () => {
    expect(vista('completo').pagina!.endereco).toEqual({
      texto: 'https://agenda.exemplo.com.br/studio-aurora',
      href: 'https://agenda.exemplo.com.br/studio-aurora',
      copiar: true,
    });
    expect(vista('sem-endereco').pagina).toEqual({
      frase: 'A página está aberta para reservas. Envie este endereço às suas clientes.',
      endereco: { texto: '/studio-aurora', href: '/studio-aurora', copiar: false },
    });
  });

  it('CA-21: estado e passos desconhecidos → frase neutra, sem passos nem "Nova reserva", com a agenda', () => {
    const m = vista('falha');
    expect(m.dia.paradas).toHaveLength(5);
    expect([m.passos, m.opcionais, m.dia.acoes.novaReserva]).toEqual([null, [], null]);
    expect(m.dia.acoes.verAgenda).toBe('/dev/agenda?data=2026-12-28&visao=dia');
    expect(m.pagina!.frase).toBe('Não foi possível verificar agora se a página está recebendo reservas.');
  });

  it('D-7: só os passos falharam → neutra se `agendar` é permitido, indisponível se foi negado', () => {
    const ativa = demonstrar('completo').dados;
    const suspensa = demonstrar('suspenso').dados;
    const semPassos = (d: DadosDoInicio) => montar({ ...d, gestor: { ...d.gestor!, passos: null } });
    expect(semPassos(ativa).pagina!.frase).toBe('Não foi possível verificar agora se a página está recebendo reservas.');
    expect(semPassos(ativa).dia.acoes.novaReserva!.primaria).toBe(true);
    expect(semPassos(suspensa).pagina!.frase).toContain('Agendamento indisponível');
  });

  it('endereço não lido: a frase própria, sem link', () => {
    const d = demonstrar('completo').dados;
    expect(montar({ ...d, gestor: { ...d.gestor!, slug: null } }).pagina).toEqual({
      frase: 'Não foi possível carregar o endereço da página. Recarregue para tentar de novo.',
      endereco: null,
    });
  });
});

describe('papel e jornada (RN-2, RN-3, RN-14)', () => {
  it('CA-12: profissional sem nome de profissional, passos, opcionais nem página', () => {
    const m = vista('profissional');
    expect([m.passos, m.opcionais, m.pagina]).toEqual([null, [], null]);
    expect(m.dia.paradas.length).toBeGreaterThan(0);
    expect(m.dia.paradas.every((p) => !('profissional' in p))).toBe(true);
    expect(JSON.stringify(m)).not.toMatch(/Bia|Carla|assinatura|studio-aurora/);
    expect(m.dia.acoes.novaReserva!.href).toBe('/dev/reserva-nova?data=2026-12-28&profissional=demo-ana');
  });

  it('CA-14: profissional sem jornada recebe a orientação; com jornada ou sem saber, não', () => {
    const d = demonstrar('profissional-sem-jornada').dados;
    const minha = '/painel/profissionais/demo-ana/jornada';
    expect(montar(d).dia.jornada).toEqual({
      aviso: 'Sua jornada ainda não foi cadastrada. Fale com o gestor do salão.',
      cadastrar: null,
      minha,
    });
    for (const temJornada of [true, null]) {
      expect(montar({ ...d, proprio: { profissionalId: 'demo-ana', temJornada } }).dia.jornada).toEqual({ aviso: null, cadastrar: null, minha });
    }
  });

  it('gestor que atende sem jornada: link para cadastrar, só com `configurar` e sem repetir o passo', () => {
    const minha = '/painel/profissionais/demo-ana/jornada';
    const sem = (v: Vista) => ({ ...demonstrar(v).dados, proprio: { profissionalId: 'demo-ana', temJornada: false } });
    expect(montar(sem('completo')).dia.jornada).toEqual({ aviso: 'Sua jornada ainda não foi cadastrada.', cadastrar: minha, minha });
    expect(montar(sem('suspenso')).dia.jornada).toEqual({ aviso: 'Sua jornada ainda não foi cadastrada.', cadastrar: null, minha });
    expect(montar(sem('causa-jornada')).dia.jornada).toEqual({ aviso: null, cadastrar: null, minha });
    // CA-13: sem perfil não há "Minha jornada".
    expect(vista('novo').dia.jornada).toEqual({ aviso: null, cadastrar: null, minha: null });
  });
});

it('nenhuma vista fala em preço nem telefone, e todas montam', () => {
  expect(NOMES_DAS_VISTAS).toHaveLength(20);
  for (const v of NOMES_DAS_VISTAS) expect(JSON.stringify(vista(v)), v).not.toMatch(/R\$|\+55/);
});
