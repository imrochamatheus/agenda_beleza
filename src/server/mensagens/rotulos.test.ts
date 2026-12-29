import { describe, expect, it } from 'vitest';

import { rotuloDaMensagem } from './rotulos';
import type { CanalMensagem, EstadoMensagem, TipoMensagem } from './tipos';

const TIPOS: TipoMensagem[] = ['confirmacao', 'remarcacao', 'cancelamento', 'convite_avaliacao', 'lembrete'];
const ESTADOS: EstadoMensagem[] = ['pendente', 'enviando', 'enviada', 'falhou', 'nao_enviada', 'substituida', 'cancelada_anonimizacao'];

const r = (tipo: TipoMensagem, estado: EstadoMensagem, erroCodigo: string | null = null, revisao = 1, canal: CanalMensagem = 'whatsapp') =>
  rotuloDaMensagem({ tipo, canal, revisao, estado, erroCodigo });

describe('rotuloDaMensagem (CA-4, tabela do design §0)', () => {
  const esperado: Record<EstadoMensagem, [string, string, string, string, string]> = {
    enviada: ['Confirmação enviada por WhatsApp', 'Remarcação 1 enviada por WhatsApp', 'Cancelamento enviado por WhatsApp', 'Convite de avaliação enviado por WhatsApp', 'Lembrete enviado por WhatsApp'],
    pendente: ['Confirmação aguardando envio por WhatsApp', 'Remarcação 1 aguardando envio por WhatsApp', 'Cancelamento aguardando envio por WhatsApp', 'Convite de avaliação aguardando envio por WhatsApp', 'Lembrete aguardando envio por WhatsApp'],
    enviando: ['Confirmação sendo enviada por WhatsApp', 'Remarcação 1 sendo enviada por WhatsApp', 'Cancelamento sendo enviado por WhatsApp', 'Convite de avaliação sendo enviado por WhatsApp', 'Lembrete sendo enviado por WhatsApp'],
    nao_enviada: ['Confirmação não enviada', 'Remarcação 1 não enviada', 'Cancelamento não enviado', 'Convite de avaliação não enviado', 'Lembrete não enviado'],
    cancelada_anonimizacao: ['Confirmação não enviada', 'Remarcação 1 não enviada', 'Cancelamento não enviado', 'Convite de avaliação não enviado', 'Lembrete não enviado'],
    substituida: [
      'Confirmação substituída por alteração posterior',
      'Remarcação 1 substituída por alteração posterior',
      'Cancelamento substituído por alteração posterior',
      'Convite de avaliação substituído por alteração posterior',
      'Lembrete substituído por alteração posterior',
    ],
    falhou: [
      'Falha ao enviar confirmação por WhatsApp',
      'Falha ao enviar remarcação 1 por WhatsApp',
      'Falha ao enviar cancelamento por WhatsApp',
      'Falha ao enviar convite de avaliação por WhatsApp',
      'Falha ao enviar lembrete por WhatsApp',
    ],
  };

  it.each(ESTADOS)('rótulo de cada tipo no estado %s', (estado) => {
    expect(TIPOS.map((t) => r(t, estado).rotulo)).toEqual(esperado[estado]);
  });

  it('D-056 CB-18: por e-mail, onde o rótulo fala de um envio; os demais estados não citam canal', () => {
    const porEmail = (tipo: TipoMensagem, estado: EstadoMensagem) => r(tipo, estado, null, 1, 'email').rotulo;
    expect(porEmail('lembrete', 'enviada')).toBe('Lembrete enviado por e-mail');
    expect(porEmail('remarcacao', 'falhou')).toBe('Falha ao enviar remarcação 1 por e-mail');
    expect(porEmail('cancelamento', 'pendente')).toBe('Cancelamento aguardando envio por e-mail');
    expect(porEmail('convite_avaliacao', 'enviando')).toBe('Convite de avaliação sendo enviado por e-mail');
    for (const estado of ['nao_enviada', 'substituida', 'cancelada_anonimizacao'] as const) {
      for (const tipo of TIPOS) expect(porEmail(tipo, estado)).not.toMatch(/WhatsApp|e-mail/);
    }
  });

  it('D-056 CB-18: motivos dos canais', () => {
    expect(r('remarcacao', 'nao_enviada', 'sem_email').motivo).toBe('A cliente não tem e-mail cadastrado. Avise por telefone.');
    expect(r('lembrete', 'nao_enviada', 'limite_mensal').motivo).toBe(
      'O limite de lembretes por WhatsApp deste mês acabou e a cliente não tem e-mail cadastrado. Avise por telefone.',
    );
    expect(r('confirmacao', 'nao_enviada', 'canal_desativado').motivo).toBe('Este aviso não é mais enviado por WhatsApp.');
    for (const codigo of ['email_invalido', 'email_recusado']) {
      expect(r('cancelamento', 'falhou', codigo).motivo).toBe('O e-mail da cliente não foi aceito. Confira o endereço ou avise por telefone.');
    }
    expect(r('cancelamento', 'falhou', 'sem_email').motivo).toBeNull();
  });

  it('a revisão aparece só na remarcação', () => {
    expect(r('remarcacao', 'enviada', null, 2).rotulo).toBe('Remarcação 2 enviada por WhatsApp');
    expect(r('confirmacao', 'enviada', null, 2).rotulo).toBe('Confirmação enviada por WhatsApp');
    expect(r('lembrete', 'enviada', null, 3).rotulo).toBe('Lembrete enviado por WhatsApp');
    expect(r('cancelamento', 'enviada', null, 3).rotulo).toBe('Cancelamento enviado por WhatsApp');
  });

  it('motivos mapeados por lista fechada', () => {
    expect(r('confirmacao', 'falhou', 'resultado_incerto').motivo).toBe('Não foi possível confirmar se a mensagem foi entregue.');
    expect(r('convite_avaliacao', 'falhou', 'link_indisponivel').motivo).toBe('Link de avaliação indisponível.');
    expect(r('confirmacao', 'nao_enviada', 'sem_consentimento').motivo).toBe('A cliente não autorizou receber mensagens.');
    expect(r('lembrete', 'nao_enviada', 'sem_consentimento_lembrete').motivo).toBe('A cliente ainda não autorizou lembretes.');
    expect(r('lembrete', 'nao_enviada', 'fora_do_prazo').motivo).toBe('O prazo do lembrete já tinha passado.');
    expect(r('confirmacao', 'cancelada_anonimizacao').motivo).toBe('Cliente removida; a mensagem foi cancelada.');
  });

  it('código desconhecido, bruto ou de outro estado não vira motivo nem aparece', () => {
    for (const estado of ESTADOS) {
      for (const codigo of ['limite_de_taxa', 'erro_desconhecido', 'SENTINELA_XYZ']) {
        const x = r('confirmacao', estado, codigo);
        expect(JSON.stringify(x)).not.toContain(codigo);
        if (estado !== 'cancelada_anonimizacao') expect(x.motivo).toBeNull();
      }
    }
    expect(r('confirmacao', 'falhou', 'sem_consentimento').motivo).toBeNull();
    expect(r('confirmacao', 'enviada', 'resultado_incerto').motivo).toBeNull();
    expect(r('lembrete', 'falhou', 'fora_do_prazo').motivo).toBeNull();
  });

  it('substituída por obsoleta mostra que a reserva mudou antes do envio', () => {
    expect(r('confirmacao', 'substituida', 'obsoleta').rotulo).toBe('Confirmação não enviada: a reserva mudou antes do envio');
    expect(r('remarcacao', 'substituida', 'obsoleta').rotulo).toBe('Remarcação 1 não enviada: a reserva mudou antes do envio');
    expect(r('cancelamento', 'substituida', 'obsoleta').rotulo).toBe('Cancelamento não enviado: a reserva mudou antes do envio');
  });
});
