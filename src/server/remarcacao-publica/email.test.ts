import { describe, expect, it, vi } from 'vitest';

import { ErroEnvioEmail, ErroValidacaoEmail } from '@/server/integrations/email/port';
import type { DadosDoAviso } from '@/server/repos/remarcacao-cliente';
import { criarAvisoRemarcacao } from '@/worker/handlers/aviso-remarcacao';
import type { ContextoJob } from '@/worker/handlers/tipos';

import { ErroAvisoReagendado } from './aviso';
import { montarEmailDeRemarcacao } from './email';

const sp = (dia: string, hora: string) => new Date(`2027-01-${dia}T${hora}:00-03:00`);
const DADOS: DadosDoAviso & { gestor: { nome: string; email: string } } = {
  reservaId: '11111111-1111-4111-8111-111111111111',
  salaoNome: 'Studio\nAurora',
  fuso: 'America/Sao_Paulo',
  gestor: { nome: 'Helena', email: 'helena@exemplo.com' },
  antes: [
    { servicoNome: 'Corte', profissionalNome: 'Ana', inicio: sp('12', '10:00'), fim: sp('12', '11:00') },
    { servicoNome: 'Barba', profissionalNome: 'Davi', inicio: sp('12', '11:00'), fim: sp('12', '11:30') },
  ],
  depois: [
    { servicoNome: 'Corte', profissionalNome: 'Da\r\nvi', inicio: sp('15', '14:00'), fim: sp('15', '15:00') },
    { servicoNome: 'Barba', profissionalNome: 'Davi', inicio: sp('15', '15:00'), fim: sp('15', '15:30') },
  ],
};

describe('e-mail da remarcação (D-058 web-design §8)', () => {
  it('assunto e corpo exatos, com dois serviços e sem quebra de linha nos nomes', () => {
    expect(montarEmailDeRemarcacao(DADOS, 'https://exemplo.com/')).toEqual({
      assunto: 'Horário remarcado: agora é 15/01/2027 às 14:00',
      texto: `Olá, Helena!

Um agendamento do salão "Studio Aurora" foi remarcado pelo link.

Antes: Terça-feira, 12/01/2027
10:00 a 11:00, Corte com Ana
11:00 a 11:30, Barba com Davi

Depois: Sexta-feira, 15/01/2027
14:00 a 15:00, Corte com Da vi
15:00 a 15:30, Barba com Davi

A agenda já está atualizada. Veja a reserva no painel:

https://exemplo.com/painel/agenda/reservas/11111111-1111-4111-8111-111111111111
`,
    });
  });
});

describe('handler aviso-remarcacao', () => {
  const payload = { salaoId: '22222222-2222-4222-8222-222222222222', remarcacaoId: '33333333-3333-4333-8333-333333333333' };
  const rodar = async (dados: DadosDoAviso | null | Error, enviar = vi.fn(async () => ({ provedorId: 'x' }))) => {
    const log = vi.fn();
    const h = criarAvisoRemarcacao({
      email: () => ({ enviar }),
      appUrl: () => 'https://exemplo.com',
      ler: async () => {
        if (dados instanceof Error) throw dados;
        return dados;
      },
    });
    const erro = await h.processar(payload, { log } as unknown as ContextoJob).then(() => null, (e: unknown) => e);
    return { log, enviar, erro };
  };

  it('envia ao gestor e registra só ids', async () => {
    const { log, enviar, erro } = await rodar(DADOS);
    expect(erro).toBeNull();
    expect(enviar).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ para: 'helena@exemplo.com' }));
    expect(log.mock.calls).toEqual([['aviso_remarcacao.enviado', payload]]);
  });

  it('sem linha ou sem e-mail confirmado: termina com log, sem enviar', async () => {
    for (const d of [null, { ...DADOS, gestor: null }]) {
      const { log, enviar, erro } = await rodar(d);
      expect(erro).toBeNull();
      expect(enviar).not.toHaveBeenCalled();
      expect(log).toHaveBeenCalledExactlyOnceWith('aviso_remarcacao.sem_destino', payload);
    }
  });

  it('falha temporária, desconhecida ou de leitura: erro fixo sem causa, para nova tentativa', async () => {
    const falhas = [new ErroEnvioEmail('conexao', true), new Error('segredo helena@exemplo.com')];
    for (const f of falhas) {
      const { erro } = await rodar(DADOS, vi.fn().mockRejectedValue(f));
      expect(erro).toBeInstanceOf(ErroAvisoReagendado);
      expect((erro as Error).cause).toBeUndefined();
      expect((erro as Error).message).toBe('aviso de remarcação reagendado');
    }
    expect((await rodar(new Error('banco'))).erro).toBeInstanceOf(ErroAvisoReagendado);
  });

  it('recusa definitiva ou mensagem inválida: conclui com o código no log', async () => {
    for (const [f, codigo] of [[new ErroEnvioEmail('recusado', false), 'recusado'], [new ErroValidacaoEmail('para'), 'mensagem_invalida']] as const) {
      const { erro, log } = await rodar(DADOS, vi.fn().mockRejectedValue(f));
      expect(erro).toBeNull();
      expect(log).toHaveBeenCalledExactlyOnceWith('aviso_remarcacao.falhou', { ...payload, codigo });
    }
  });
});
