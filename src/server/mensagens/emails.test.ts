import { describe, expect, it } from 'vitest';

import { validarMensagemEmail } from '@/server/integrations/email/port';

import { montarEmail } from './emails';
import type { DadosDeEmail } from './emails';
import type { TipoRegistravel } from './tipos';

// 2026-11-25T12:00:00Z = 09:00 em São Paulo
const item = (iso: string, servicoNome: string, profissionalNome: string, status: 'confirmado' | 'cancelado' = 'confirmado', revisao = 1) => ({
  inicio: new Date(iso), servicoNome, profissionalNome, status, revisao,
});
const LINK = 'https://plim.exemplo/studio/avaliar/abc';
const dados = (o: Partial<DadosDeEmail> = {}): DadosDeEmail => ({
  salaoNome: 'Studio Terra',
  fuso: 'America/Sao_Paulo',
  itens: [item('2026-11-25T13:00:00Z', 'Hidratação', 'Bia'), item('2026-11-25T12:00:00Z', 'Escova', 'Ana')],
  revisao: 1,
  contato: '(11) 91234-5678',
  link: LINK,
  ...o,
});
const RODAPE = 'Mensagem automática enviada pelo Plim em nome do salão Studio Terra. Não responda a este e-mail.';
const TIPOS: TipoRegistravel[] = ['lembrete', 'remarcacao', 'cancelamento', 'convite_avaliacao'];

describe('montarEmail (D-056 §4, CB-12)', () => {
  it('lembrete', () => {
    expect(montarEmail('lembrete', dados())).toEqual({
      assunto: 'Lembrete: seu horário no Studio Terra em 25/11/2026',
      texto: `Olá!

Lembrete do seu horário no Studio Terra, em 25/11/2026:
09:00 Escova com Ana
10:00 Hidratação com Bia

Se precisar mudar algo, fale com o salão: (11) 91234-5678

${RODAPE}`,
    });
  });

  it('remarcação: novo dia e hora', () => {
    expect(montarEmail('remarcacao', dados({ itens: [item('2026-11-26T12:00:00Z', 'Escova', 'Ana', 'confirmado', 2), item('2026-11-26T15:00:00Z', 'Corte', 'Bia')], revisao: 2 }))).toEqual({
      assunto: 'Seu horário no Studio Terra foi remarcado para 26/11/2026',
      texto: `Olá!

Seu horário no Studio Terra foi remarcado. O novo dia e hora: 26/11/2026
09:00 Escova com Ana

Se precisar mudar algo, fale com o salão: (11) 91234-5678

${RODAPE}`,
    });
  });

  it('cancelamento de tudo e de uma parte', () => {
    const cancelada = item('2026-11-25T12:00:00Z', 'Escova', 'Ana', 'cancelado');
    const corpo = (extra: string) => `Olá!

Foi cancelado no Studio Terra, em 25/11/2026:
09:00 Escova com Ana

${extra}Qualquer dúvida, fale com o salão: (11) 91234-5678

${RODAPE}`;
    expect(montarEmail('cancelamento', dados({ itens: [cancelada] }))).toEqual({
      assunto: 'Horário cancelado no Studio Terra em 25/11/2026',
      texto: corpo(''),
    });
    expect(montarEmail('cancelamento', dados({ itens: [cancelada, item('2026-11-25T15:00:00Z', 'Corte', 'Bia', 'confirmado', 0)] })).texto).toBe(
      corpo('Os outros serviços dessa reserva continuam marcados.\n\n'),
    );
  });

  it('convite: o link numa linha própria; sem link → RangeError', () => {
    expect(montarEmail('convite_avaliacao', dados())).toEqual({
      assunto: 'Como foi seu atendimento no Studio Terra?',
      texto: `Olá!

Obrigado por ter vindo ao Studio Terra. Conte como foi por este link, que é só seu:
${LINK}

Qualquer dúvida, fale com o salão: (11) 91234-5678

${RODAPE}`,
    });
    expect(() => montarEmail('convite_avaliacao', dados({ link: undefined }))).toThrow(RangeError);
  });

  it('o link da avaliação só aparece no convite', () => {
    for (const tipo of ['lembrete', 'remarcacao'] as const) expect(montarEmail(tipo, dados()).texto).not.toContain(LINK);
  });

  it('data e hora no fuso do salão', () => {
    const itens = [item('2026-11-21T02:30:00Z', 'Corte', 'Marina')];
    expect(montarEmail('lembrete', dados({ itens })).texto).toContain('em 20/11/2026:\n23:30 Corte com Marina');
    expect(montarEmail('lembrete', dados({ itens, fuso: 'UTC' })).texto).toContain('em 21/11/2026:\n02:30 Corte com Marina');
  });

  it.each(TIPOS)('%s: nomes malformados não quebram o assunto nem criam linhas; a porta aceita', (tipo) => {
    const status = tipo === 'cancelamento' ? 'cancelado' : 'confirmado';
    const e = montarEmail(tipo, dados({
      salaoNome: 'Studio\r\nBcc: x@y.test\u2028Terra',
      itens: [item('2026-11-25T12:00:00Z', 'Corte\nfalso', 'Ana\tLima', status)],
    }));
    expect(e.assunto).toContain('Studio Bcc: x@y.test Terra');
    expect(e.assunto).not.toMatch(/[\p{Cc}\u2028\u2029]/u);
    if (tipo !== 'convite_avaliacao') expect(e.texto).toContain('\n09:00 Corte falso com Ana Lima\n');
    expect(() => validarMensagemEmail({ para: 'ana@exemplo.test', ...e })).not.toThrow();
  });
});
