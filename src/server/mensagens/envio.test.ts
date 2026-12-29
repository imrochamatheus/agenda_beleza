import { describe, expect, it, vi } from 'vitest';

import { ErroEnvioEmail, ErroValidacaoEmail } from '@/server/integrations/email/port';
import type { MensagemEmail, PortaEmail } from '@/server/integrations/email/port';
import { ErroEnvioPermanente, ErroEnvioTemporario, validarEnvioModelo } from '@/server/integrations/whatsapp/port';
import type { EnvioModelo, PortaWhatsApp } from '@/server/integrations/whatsapp/port';
import { NaoImplementado } from '@/server/integrations/nao-implementado';
import type { RepoMensagemSistema } from '@/server/repos/mensagem-sistema';
import type { ConclusaoEnvio, ContextoDeEnvio, ResultadoInicio } from '@/server/repos/tipos';

import { classificar, decidirNoEnvio, enviarMensagem } from './envio';
import type { CamposDeLog, DependenciasEnvio } from './envio';

const ID = '6f1c2b8e-3d4a-4b5c-9d6e-7f8091a2b3c4';
const SALAO = '0b0c5f6e-4a7d-4f0a-9a43-1f7f3c1e2d10';
const RESERVA = '5d2a9b1c-3e4f-4a5b-8c6d-7e8f9a0b1c2d';
const TEL = '+5511987654321';
const EMAIL = 'ana.sigilo@exemplo.test';
const AGORA = new Date('2026-11-21T12:00:00Z');
const INICIO = new Date('2026-11-25T13:00:00Z');
const HORA = 3_600_000;
const PRAZO = { agora: AGORA, antecedenciaMs: 24 * HORA };
const LINK = 'https://app.exemplo/avaliar/SEGREDO-do-link-123';

const contexto = (o: Partial<ContextoDeEnvio> = {}): ContextoDeEnvio => ({
  tipo: 'lembrete',
  canal: 'whatsapp',
  mensagemRevisao: 0,
  reservaId: RESERVA,
  reserva: { revisao: 0, status: 'confirmado', inicio: INICIO },
  itens: [
    { inicio: new Date('2026-11-25T13:00:00Z'), fim: new Date('2026-11-25T13:30:00Z'), status: 'confirmado', revisao: 0, servicoNome: 'Corte', profissionalNome: 'Marina' },
    { inicio: new Date('2026-11-25T13:30:00Z'), fim: new Date('2026-11-25T14:00:00Z'), status: 'confirmado', revisao: 0, servicoNome: 'Escova', profissionalNome: 'Bia' },
  ],
  salaoNome: 'Studio Terra',
  salaoWhatsapp: '+5511912345678',
  salaoTelefone: '+551133334444',
  slugAtual: 'studio-terra',
  fuso: 'America/Sao_Paulo',
  clienteAnonimizada: false,
  telefone: TEL,
  email: EMAIL,
  consentimentoMensagens: true,
  consentimentoConvite: true,
  consentimentoLembrete: true,
  ...o,
});

function montar(opcoes: {
  inicio?: ResultadoInicio;
  tipo?: 'lembrete' | 'remarcacao' | 'convite_avaliacao';
  /** Contexto lido no T1 além do tipo e do canal. */
  ctx?: Partial<ContextoDeEnvio>;
  porta?: PortaWhatsApp['enviarModelo'];
  portaEmail?: PortaEmail['enviar'];
  gerarLink?: DependenciasEnvio['gerarLink'];
  gerarLinkRemarcacao?: DependenciasEnvio['gerarLinkRemarcacao'];
  localizar?: Awaited<ReturnType<RepoMensagemSistema['localizar']>>;
  concluir?: boolean;
}) {
  const c = contexto({ tipo: opcoes.tipo ?? 'lembrete', canal: opcoes.tipo && opcoes.tipo !== 'lembrete' ? 'email' : 'whatsapp', ...opcoes.ctx });
  const { tipo, canal } = c;
  const emails: MensagemEmail[] = [];
  const concluidos: ConclusaoEnvio[] = [];
  const envios: EnvioModelo[] = [];
  const logs: { evento: string; campos: CamposDeLog }[] = [];
  const sistema = {
    localizar: vi.fn(async () => (opcoes.localizar === undefined ? { salaoId: SALAO, estado: 'pendente' as const } : opcoes.localizar)),
    iniciarEnvio: vi.fn(async (): Promise<ResultadoInicio> =>
      opcoes.inicio ?? { resultado: 'enviar', tentativaId: 't1', numero: 1, destino: { canal, endereco: canal === 'email' ? EMAIL : TEL }, tipo, revisao: c.mensagemRevisao, reservaId: RESERVA, contexto: c }),
    concluirEnvio: vi.fn(async (_s: string, _i: string, _t: string, r: ConclusaoEnvio) => {
      concluidos.push(r);
      return opcoes.concluir ?? true;
    }),
    listarPendentesAntigas: vi.fn(),
    expirarEnviandoPresas: vi.fn(),
  } as unknown as RepoMensagemSistema;
  const porta: PortaWhatsApp = {
    enviarModelo:
      opcoes.porta ??
      (async (e) => {
        envios.push(e);
        return { provedorMensagemId: 'wamid.1' };
      }),
  };
  const portaEmail: PortaEmail = {
    enviar:
      opcoes.portaEmail ??
      (async (e) => {
        emails.push(e);
        return { provedorId: '<id@smtp>' };
      }),
  };
  const deps: DependenciasEnvio = {
    whatsapp: () => porta,
    email: () => portaEmail,
    appUrl: () => 'https://app.exemplo',
    gerarLink: opcoes.gerarLink,
    gerarLinkRemarcacao: opcoes.gerarLinkRemarcacao,
    agora: () => AGORA,
    antecedenciaLembreteMs: () => PRAZO.antecedenciaMs,
    sistema,
    log: (evento, campos) => logs.push({ evento, campos }),
  };
  return { deps, sistema, concluidos, envios, emails, logs };
}

const tent = (atual: number, maxima = 5) => ({ atual, maxima });

describe('enviarMensagem: caminhos sem envio', () => {
  it('mensagem inexistente → concluida, log mensagem.nao_encontrada, sem reivindicar', async () => {
    const m = montar({ localizar: null });
    expect(await enviarMensagem(ID, tent(1), m.deps)).toBe('concluida');
    expect(m.logs).toEqual([{ evento: 'mensagem.nao_encontrada', campos: { mensagemId: ID } }]);
    expect(m.sistema.iniciarEnvio).not.toHaveBeenCalled();
  });

  it('não reivindicada → concluida sem chamar o adaptador', async () => {
    const m = montar({ inicio: { resultado: 'nao_reivindicada' }, localizar: { salaoId: SALAO, estado: 'enviada' } });
    expect(await enviarMensagem(ID, tent(1), m.deps)).toBe('concluida');
    expect(m.logs).toEqual([{ evento: 'mensagem.nao_reivindicada', campos: { mensagemId: ID, estado: 'enviada' } }]);
    expect(m.envios).toEqual([]);
  });

  it('terminal → concluida, log com estado e código, sem adaptador', async () => {
    const m = montar({ inicio: { resultado: 'terminal', estado: 'nao_enviada', erroCodigo: 'canal_desativado', tipo: 'confirmacao', canal: 'whatsapp', revisao: 0 } });
    expect(await enviarMensagem(ID, tent(1), m.deps)).toBe('concluida');
    expect(m.logs[0]).toEqual({ evento: 'mensagem.encerrada', campos: { mensagemId: ID, tipo: 'confirmacao', canal: 'whatsapp', revisao: 0, estado: 'nao_enviada', erroCodigo: 'canal_desativado' } });
    expect(m.envios).toEqual([]);
  });

  it('o salão do contexto é o da linha e o relógio injetado é usado', async () => {
    const m = montar({});
    await enviarMensagem(ID, tent(1), m.deps);
    expect(m.sistema.iniciarEnvio).toHaveBeenCalledWith(SALAO, ID, AGORA, expect.any(Function));
    expect(m.sistema.concluirEnvio).toHaveBeenCalledWith(SALAO, ID, 't1', expect.anything(), AGORA);
  });
});

describe('enviarMensagem: sucesso (CA-1)', () => {
  it('envia com chave reserva:tipo:revisao e parâmetros do contexto, e fecha como sucesso', async () => {
    const m = montar({});
    expect(await enviarMensagem(ID, tent(1), m.deps)).toBe('concluida');
    expect(m.envios).toEqual([
      {
        destinatarioE164: TEL,
        modelo: 'lembrete',
        chaveIdempotencia: `${RESERVA}:lembrete:0`,
        parametros: { salao: 'Studio Terra', data: '25/11/2026', itens: '10:00 Corte com Marina; 10:30 Escova com Bia', contato: '(11) 91234-5678' },
      },
    ]);
    expect(m.concluidos).toEqual([{ resultado: 'sucesso', provedorMensagemId: 'wamid.1' }]);
    expect(m.logs).toEqual([{ evento: 'mensagem.enviada', campos: { mensagemId: ID, tipo: 'lembrete', canal: 'whatsapp', revisao: 0, tentativa: 1, estado: 'enviada' } }]);
  });

  it('sucesso sem escrita (linha mudou de estado) → fechamento_ignorado', async () => {
    const m = montar({ concluir: false });
    expect(await enviarMensagem(ID, tent(1), m.deps)).toBe('concluida');
    expect(m.logs[0].evento).toBe('mensagem.fechamento_ignorado');
  });
});

describe('enviarMensagem: falhas (A-6; CA-2, CA-3, CA-17)', () => {
  const falhando = (erro: unknown) => async () => {
    throw erro;
  };

  it('temporária com retentativas restantes → pendente e reagendar', async () => {
    const m = montar({ porta: falhando(new ErroEnvioTemporario('limite_de_taxa')) });
    expect(await enviarMensagem(ID, tent(2, 5), m.deps)).toBe('reagendar');
    expect(m.concluidos).toEqual([{ resultado: 'falha', estadoFinal: 'pendente', erroCodigo: 'limite_de_taxa', erroDetalhe: 'falha temporária' }]);
    expect(m.logs[0]).toEqual({ evento: 'mensagem.tentativa_falhou', campos: { mensagemId: ID, tipo: 'lembrete', canal: 'whatsapp', revisao: 0, tentativa: 1, estado: 'pendente', erroCodigo: 'limite_de_taxa' } });
  });

  it('temporária na última tentativa → falhou e concluida', async () => {
    const m = montar({ porta: falhando(new ErroEnvioTemporario('limite_de_taxa')) });
    expect(await enviarMensagem(ID, tent(5, 5), m.deps)).toBe('concluida');
    expect(m.concluidos).toEqual([{ resultado: 'falha', estadoFinal: 'falhou', erroCodigo: 'limite_de_taxa', erroDetalhe: 'falha temporária' }]);
  });

  it('permanente → falhou imediatamente, mesmo na primeira tentativa', async () => {
    const m = montar({ porta: falhando(new ErroEnvioPermanente('numero_invalido')) });
    expect(await enviarMensagem(ID, tent(1, 5), m.deps)).toBe('concluida');
    expect(m.concluidos).toEqual([{ resultado: 'falha', estadoFinal: 'falhou', erroCodigo: 'numero_invalido', erroDetalhe: 'falha permanente' }]);
  });

  it.each([
    ['erro desconhecido', new Error(`falha com ${TEL} e Cliente Ana`)],
    ['NaoImplementado', new NaoImplementado('E7.2')],
    ['valor lançado que não é Error', 'texto'],
  ])('%s → temporária com erro_desconhecido, sem ecoar a mensagem', async (_n, erro) => {
    const m = montar({ porta: falhando(erro) });
    expect(await enviarMensagem(ID, tent(1), m.deps)).toBe('reagendar');
    expect(m.concluidos).toEqual([{ resultado: 'falha', estadoFinal: 'pendente', erroCodigo: 'erro_desconhecido', erroDetalhe: 'falha temporária' }]);
    expect(JSON.stringify([m.logs, m.concluidos])).not.toContain(TEL);
  });

  it.each(['Com Espaço', '', 'x'.repeat(41), "a'b", 'ÀÉ'])('código fora do conjunto fechado (%j) → erro_desconhecido', async (codigo) => {
    const m = montar({ porta: falhando(new ErroEnvioPermanente(codigo)) });
    await enviarMensagem(ID, tent(1), m.deps);
    expect(m.concluidos[0]).toMatchObject({ erroCodigo: 'erro_desconhecido' });
  });

  it('entrada inválida da porta (telefone fora do padrão) é permanente (CA-17)', async () => {
    const m = montar({
      inicio: { resultado: 'enviar', tentativaId: 't1', numero: 1, destino: { canal: 'whatsapp', endereco: '+12025550123' }, tipo: 'lembrete', revisao: 0, reservaId: RESERVA, contexto: contexto() },
      porta: async (e) => {
        const erro = validarEnvioModelo(e);
        if (erro) throw erro;
        return { provedorMensagemId: 'x' };
      },
    });
    expect(await enviarMensagem(ID, tent(1), m.deps)).toBe('concluida');
    expect(m.concluidos).toEqual([{ resultado: 'falha', estadoFinal: 'falhou', erroCodigo: 'destinatario_invalido', erroDetalhe: 'falha permanente' }]);
  });

  it('falha sem escrita no fechamento → fechamento_ignorado e concluida', async () => {
    const m = montar({ porta: falhando(new ErroEnvioTemporario('x')), concluir: false });
    expect(await enviarMensagem(ID, tent(1), m.deps)).toBe('concluida');
    expect(m.logs[0].evento).toBe('mensagem.fechamento_ignorado');
  });

  it('falha ao fechar a tentativa (banco) propaga: o job é reentregue e não reenvia', async () => {
    const m = montar({});
    (m.sistema.concluirEnvio as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('banco fora'));
    await expect(enviarMensagem(ID, tent(1), m.deps)).rejects.toThrow('banco fora');
    expect(m.envios).toHaveLength(1);
  });
});

describe('enviarMensagem: convite_avaliacao e o link (RN-14, CA-11)', () => {
  it('gera o link no envio, entrega no corpo do e-mail e nunca o registra (CB-3)', async () => {
    const gerar = vi.fn(async () => LINK);
    const m = montar({ tipo: 'convite_avaliacao', gerarLink: gerar });
    expect(await enviarMensagem(ID, tent(1), m.deps)).toBe('concluida');
    expect(gerar).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'sistema', salaoId: SALAO, origem: 'worker-mensagens' }), RESERVA);
    expect(m.envios).toEqual([]);
    expect(m.emails).toEqual([{ para: EMAIL, assunto: 'Como foi seu atendimento no Studio Terra?', texto: expect.stringContaining(LINK) }]);
    expect(m.concluidos).toEqual([{ resultado: 'sucesso', provedorMensagemId: '<id@smtp>' }]);
    expect(JSON.stringify([m.logs, m.concluidos, m.sistema.concluirEnvio])).not.toContain('SEGREDO');
  });

  it('sem gerador → falha permanente link_indisponivel, sem chamar o adaptador', async () => {
    const m = montar({ tipo: 'convite_avaliacao' });
    expect(await enviarMensagem(ID, tent(1), m.deps)).toBe('concluida');
    expect(m.emails).toEqual([]);
    expect(m.concluidos).toEqual([{ resultado: 'falha', estadoFinal: 'falhou', erroCodigo: 'link_indisponivel', erroDetalhe: 'falha permanente' }]);
  });

  it.each([
    ['lança com o link na mensagem', async () => { throw new Error(`falha ${LINK}`); }],
    ['devolve vazio', async () => '  '],
    ['devolve não texto', async () => 42 as unknown as string],
  ])('gerador que %s → link_indisponivel sem vazar o link', async (_n, gerar) => {
    const m = montar({ tipo: 'convite_avaliacao', gerarLink: gerar });
    await enviarMensagem(ID, tent(1), m.deps);
    expect(m.emails).toEqual([]);
    expect(m.concluidos[0]).toMatchObject({ erroCodigo: 'link_indisponivel', estadoFinal: 'falhou' });
    expect(JSON.stringify([m.logs, m.concluidos])).not.toContain('SEGREDO');
  });

  it('falha do adaptador no convite não registra o link', async () => {
    const m = montar({ tipo: 'convite_avaliacao', gerarLink: async () => LINK, portaEmail: async () => { throw new Error(`erro ${LINK} ${EMAIL}`); } });
    expect(await enviarMensagem(ID, tent(1), m.deps)).toBe('reagendar');
    expect(JSON.stringify([m.logs, m.concluidos])).not.toContain(EMAIL);
    expect(JSON.stringify([m.logs, m.concluidos])).not.toContain('SEGREDO');
  });
});

describe('enviarMensagem: canal e-mail (D-056 CB-3, CB-13)', () => {
  it('remarcação sai pela porta de e-mail; a do WhatsApp não é chamada e o endereço não vai ao log', async () => {
    const m = montar({ tipo: 'remarcacao' });
    expect(await enviarMensagem(ID, tent(1), m.deps)).toBe('concluida');
    expect(m.envios).toEqual([]);
    expect(m.emails).toEqual([
      { para: EMAIL, assunto: 'Seu horário no Studio Terra foi remarcado para 25/11/2026', texto: expect.stringContaining('10:00 Corte com Marina\n10:30 Escova com Bia') },
    ]);
    expect(m.logs).toEqual([{ evento: 'mensagem.enviada', campos: { mensagemId: ID, tipo: 'remarcacao', canal: 'email', revisao: 0, tentativa: 1, estado: 'enviada' } }]);
  });

  it('lembrete desviado para o e-mail usa a linha, sem tocar o WhatsApp (CB-8)', async () => {
    const m = montar({ ctx: { canal: 'email' } });
    await enviarMensagem(ID, tent(1), m.deps);
    expect(m.envios).toEqual([]);
    expect(m.emails[0].assunto).toBe('Lembrete: seu horário no Studio Terra em 25/11/2026');
  });

  it.each([
    ['conexao', new ErroEnvioEmail('conexao', true), false, 'email_conexao'],
    ['autenticacao, mesmo dita permanente (E-3)', new ErroEnvioEmail('autenticacao', false), false, 'email_autenticacao'],
    ['conexao, mesmo dita permanente', new ErroEnvioEmail('conexao', false), false, 'email_conexao'],
    ['recusado temporário', new ErroEnvioEmail('recusado', true), false, 'email_recusado'],
    ['recusado permanente', new ErroEnvioEmail('recusado', false), true, 'email_recusado'],
    ['outro temporário', new ErroEnvioEmail('outro', true), false, 'email_outro'],
    ['outro permanente', new ErroEnvioEmail('outro', false), true, 'email_outro'],
    ['endereço inválido', new ErroValidacaoEmail('para'), true, 'email_invalido'],
    ['assunto inválido', new ErroValidacaoEmail('assunto'), true, 'email_conteudo'],
    ['texto inválido', new ErroValidacaoEmail('texto'), true, 'email_conteudo'],
    ['desconhecido', new Error(`corpo ${LINK} para ${EMAIL}`), false, 'erro_desconhecido'],
  ])('%s', async (_n, erro, permanente, erroCodigo) => {
    expect(classificar(erro)).toEqual({ permanente, erroCodigo });
    const m = montar({ tipo: 'remarcacao', portaEmail: async () => { throw erro; } });
    expect(await enviarMensagem(ID, tent(1, 5), m.deps)).toBe(permanente ? 'concluida' : 'reagendar');
    expect(m.concluidos).toEqual([
      { resultado: 'falha', estadoFinal: permanente ? 'falhou' : 'pendente', erroCodigo, erroDetalhe: permanente ? 'falha permanente' : 'falha temporária' },
    ]);
    expect(JSON.stringify([m.logs, m.concluidos])).not.toMatch(/SEGREDO|sigilo/);
  });
});

describe('enviarMensagem: contato e link de remarcação (D-056 CB-10, CB-11)', () => {
  const contatoDe = (m: ReturnType<typeof montar>) => m.envios[0].parametros.contato;

  it('com gerador, o lembrete leva `número ou link`; o link não é registrado em lugar nenhum', async () => {
    const gerar = vi.fn(async () => LINK);
    const m = montar({ gerarLinkRemarcacao: gerar });
    await enviarMensagem(ID, tent(1), m.deps);
    expect(gerar).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'sistema', salaoId: SALAO }), RESERVA);
    expect(contatoDe(m)).toBe(`(11) 91234-5678 ou mude pelo link ${LINK}`);
    expect(JSON.stringify([m.logs, m.concluidos])).not.toContain('SEGREDO');
  });

  it.each([
    ['null', async () => null],
    ['vazio', async () => ''],
    ['não http(s)', async () => 'javascript:alert(1)'],
    ['erro com o link', async () => { throw new Error(LINK); }],
  ])('gerador que devolve %s: sai só com o número', async (nome, gerarLinkRemarcacao) => {
    const m = montar({ gerarLinkRemarcacao });
    expect(await enviarMensagem(ID, tent(1), m.deps)).toBe('concluida');
    expect(contatoDe(m)).toBe('(11) 91234-5678');
    expect(JSON.stringify([m.logs, m.concluidos])).not.toContain('SEGREDO');
    expect(m.logs.some((l) => l.evento === 'mensagem.link_remarcacao_falhou')).toBe(nome === 'erro com o link');
  });

  it('por e-mail (endereço não verificado) nenhum aviso pede nem leva o link', async () => {
    const gerarLinkRemarcacao = vi.fn(async () => LINK);
    const r = montar({ tipo: 'remarcacao', gerarLinkRemarcacao });
    await enviarMensagem(ID, tent(1), r.deps);
    expect(r.emails[0].texto).toContain('(11) 91234-5678');
    expect(r.emails[0].texto).not.toContain(LINK);
    const c = montar({ tipo: 'convite_avaliacao', gerarLink: async () => 'https://x.test/a', gerarLinkRemarcacao });
    await enviarMensagem(ID, tent(1), c.deps);
    expect(gerarLinkRemarcacao).not.toHaveBeenCalled();
  });

  it('sem número do salão: a página pública, montada com o APP_URL injetado', async () => {
    const m = montar({ ctx: { salaoWhatsapp: null, salaoTelefone: null } });
    await enviarMensagem(ID, tent(1), m.deps);
    expect(contatoDe(m)).toBe('https://app.exemplo/studio-terra');
  });
});

describe('decidirNoEnvio (RN-8, RN-12, RN-16)', () => {
  it('vigente e consentida → enviar', () => {
    expect(decidirNoEnvio(contexto(), PRAZO)).toEqual({ acao: 'enviar' });
  });

  it('anonimizada vence a vigência e o consentimento', () => {
    expect(decidirNoEnvio(contexto({ clienteAnonimizada: true, telefone: null, consentimentoMensagens: false, reserva: { revisao: 9, status: 'cancelado', inicio: INICIO } }), PRAZO)).toEqual({
      acao: 'terminal', estado: 'cancelada_anonimizacao', erroCodigo: null,
    });
  });

  it('obsoleta vence a falta de consentimento', () => {
    expect(decidirNoEnvio(contexto({ tipo: 'remarcacao', canal: 'email', consentimentoMensagens: false, mensagemRevisao: 1 }), PRAZO)).toEqual({
      acao: 'terminal', estado: 'substituida', erroCodigo: 'obsoleta',
    });
  });

  it('sem consentimento → nao_enviada', () => {
    expect(decidirNoEnvio(contexto({ tipo: 'remarcacao', canal: 'email', consentimentoMensagens: false }), PRAZO)).toEqual({ acao: 'terminal', estado: 'nao_enviada', erroCodigo: 'sem_consentimento' });
  });

  it('convite exige a finalidade do convite e reserva concluída', () => {
    const c = { tipo: 'convite_avaliacao' as const, canal: 'email' as const, reserva: { revisao: 0, status: 'concluido' as const, inicio: INICIO } };
    expect(decidirNoEnvio(contexto(c), PRAZO)).toEqual({ acao: 'enviar' });
    expect(decidirNoEnvio(contexto({ ...c, consentimentoConvite: false }), PRAZO)).toMatchObject({ estado: 'nao_enviada' });
    expect(decidirNoEnvio(contexto({ ...c, reserva: { ...c.reserva, status: 'confirmado' } }), PRAZO)).toMatchObject({ estado: 'substituida' });
  });

  it('D-056 CB-9: canal aposentado vence vigência e consentimento, e perde só para a anonimização', () => {
    for (const tipo of ['confirmacao', 'remarcacao', 'cancelamento', 'convite_avaliacao'] as const) {
      const c = { tipo, canal: 'whatsapp' as const, mensagemRevisao: 9, consentimentoMensagens: false, consentimentoConvite: false };
      expect(decidirNoEnvio(contexto(c), PRAZO), tipo).toEqual({ acao: 'terminal', estado: 'nao_enviada', erroCodigo: 'canal_desativado' });
      expect(decidirNoEnvio(contexto({ ...c, clienteAnonimizada: true }), PRAZO), tipo).toMatchObject({ estado: 'cancelada_anonimizacao' });
    }
  });

  it('D-056 CB-5: e-mail apagado entre o registro e o envio → sem_email, também no lembrete desviado', () => {
    for (const tipo of ['remarcacao', 'lembrete'] as const) {
      expect(decidirNoEnvio(contexto({ tipo, canal: 'email', email: null }), PRAZO), tipo).toEqual({ acao: 'terminal', estado: 'nao_enviada', erroCodigo: 'sem_email' });
    }
    expect(decidirNoEnvio(contexto({ email: null }), PRAZO)).toEqual({ acao: 'enviar' });
  });

  it('lembrete: 21 h + 1 ms antes sai; 21 h exatas, na hora e depois dela → fora_do_prazo (D-056 CA-15, CA-16)', () => {
    const em = (msAntes: number, antecedenciaMs = 24 * HORA) =>
      decidirNoEnvio(contexto({ tipo: 'lembrete' }), { agora: new Date(INICIO.getTime() - msAntes), antecedenciaMs });
    const fora = { acao: 'terminal', estado: 'nao_enviada', erroCodigo: 'fora_do_prazo' };
    expect(em(21 * HORA + 1)).toEqual({ acao: 'enviar' });
    expect(em(21 * HORA)).toEqual(fora);
    expect(em(0)).toEqual(fora);
    expect(em(-1)).toEqual(fora);
    // antecedência menor que a tolerância: vale até o início
    expect(em(1, 2 * HORA)).toEqual({ acao: 'enviar' });
    expect(em(0, 2 * HORA)).toEqual(fora);
    // só o lembrete tem prazo
    expect(decidirNoEnvio(contexto({ tipo: 'remarcacao', canal: 'email' }), { agora: INICIO, antecedenciaMs: 24 * HORA })).toEqual({ acao: 'enviar' });
  });

  it('lembrete: anonimizada → vigência → prazo → consentimento, nessa ordem (RN-9)', () => {
    const p = { agora: INICIO, antecedenciaMs: 24 * HORA };
    const c = { tipo: 'lembrete' as const, consentimentoLembrete: false };
    expect(decidirNoEnvio(contexto({ ...c, clienteAnonimizada: true, telefone: null }), p)).toMatchObject({ estado: 'cancelada_anonimizacao' });
    expect(decidirNoEnvio(contexto({ ...c, reserva: { revisao: 1, status: 'cancelado', inicio: INICIO } }), p)).toMatchObject({ erroCodigo: 'obsoleta' });
    expect(decidirNoEnvio(contexto(c), p)).toMatchObject({ erroCodigo: 'fora_do_prazo' });
    expect(decidirNoEnvio(contexto(c), { ...p, agora: new Date(INICIO.getTime() - 22 * HORA) })).toMatchObject({ erroCodigo: 'sem_consentimento_lembrete' });
  });
});
