import { describe, expect, it } from 'vitest';

import { TABELA_CAPACIDADES } from '@/domain/assinatura';
import type { SituacaoOperacional } from '@/domain/assinatura';
import { montarSemana } from '@/server/semana/montagem';

import { decidirPassos } from './passos';
import type { EntradaDosPassos } from './passos';

// D-054 CA-1 a CA-7 na decisão pura (RN-15 a RN-20).

const semana = (inicioMin: number, fimMin: number, dias = [1, 2, 3, 4, 5]) =>
  montarSemana(dias.map((diaSemana) => ({ diaSemana, inicioMin, fimMin })));
const MANHA = semana(540, 720);
const VAZIA = montarSemana([]);

const PRONTO: EntradaDosPassos = {
  profissionaisAtivos: ['ana'],
  executores: ['ana'],
  jornadas: new Map([['ana', MANHA]]),
  funcionamento: { definido: true, semana: semana(480, 1140) },
  fatos: { temDescricao: true, temEndereco: true, temContato: true, temFoto: true, temServicoAtivo: true },
  situacao: 'ativa',
};
const NOVO: EntradaDosPassos = {
  profissionaisAtivos: [],
  executores: [],
  jornadas: new Map(),
  funcionamento: { definido: false },
  fatos: { temDescricao: false, temEndereco: false, temContato: false, temFoto: false, temServicoAtivo: false },
  situacao: 'sem_assinatura',
};
const feitos = (e: EntradaDosPassos) => decidirPassos(e).essenciais.map((p) => p.feito);
const EM_TESTE = { situacao: 'em_teste' } as const;
const jornada = (e: EntradaDosPassos) => decidirPassos(e).essenciais[3];

describe('passos essenciais (RN-16)', () => {
  it('CA-1: salão novo, 0 de 4, na ordem assinatura, profissional, serviço, jornada, sem causa', () => {
    const d = decidirPassos(NOVO);
    expect(d.essenciais).toEqual([
      { chave: 'assinatura', feito: false, causa: null, profissionalId: null },
      { chave: 'profissional', feito: false, causa: null, profissionalId: null },
      { chave: 'servico', feito: false, causa: null, profissionalId: null },
      { chave: 'jornada', feito: false, causa: null, profissionalId: null },
    ]);
    expect(d.configurado).toBe(false);
  });

  it('CA-2: cada avanço conclui um passo; o último configura o salão', () => {
    const pago = { ...NOVO, ...EM_TESTE };
    expect(feitos(pago)).toEqual([true, false, false, false]);
    const um = { ...pago, profissionaisAtivos: ['ana'] };
    expect(feitos(um)).toEqual([true, true, false, false]);
    expect(jornada(um).profissionalId).toBe('ana');
    const dois = { ...um, executores: ['ana'], fatos: { ...um.fatos, temServicoAtivo: true } };
    expect(feitos(dois)).toEqual([true, true, true, false]);
    expect(decidirPassos(dois).configurado).toBe(false);
    const tres = { ...dois, jornadas: new Map([['ana', MANHA]]) };
    expect(feitos(tres)).toEqual([true, true, true, true]);
    expect(decidirPassos(tres).configurado).toBe(true);
  });

  it('sem assinatura e com os três cadastros: 3 de 4, e já configurado (recebe reservas)', () => {
    const e = { ...PRONTO, situacao: 'sem_assinatura' } as const;
    expect(feitos(e)).toEqual([false, true, true, true]);
    expect(decidirPassos(e).configurado).toBe(true);
  });

  it('sem serviço ofertável basta a jornada de alguém ativo, e o funcionamento não entra', () => {
    const e = { ...PRONTO, executores: [], funcionamento: { definido: true, semana: VAZIA } as const };
    expect(feitos(e)).toEqual([true, true, false, true]);
  });

  it('CA-3: serviço ativo sem quem faça → passo do serviço pendente com a causa', () => {
    expect(decidirPassos({ ...PRONTO, executores: [] }).essenciais[2]).toEqual({
      chave: 'servico',
      feito: false,
      causa: 'servico_sem_executor',
      profissionalId: null,
    });
  });

  it('CA-4: jornada só de quem não executa → causa; com a jornada do executor, concluído', () => {
    const e = { ...PRONTO, profissionaisAtivos: ['ana', 'bia'], jornadas: new Map([['bia', MANHA], ['ana', VAZIA]]) };
    expect(jornada(e)).toEqual({ chave: 'jornada', feito: false, causa: 'jornada_sem_executor', profissionalId: 'ana' });
    expect(jornada({ ...e, jornadas: new Map([['bia', MANHA], ['ana', MANHA]]) })).toMatchObject({ feito: true, causa: null });
  });

  it('CA-5: jornada fora do funcionamento (outro horário, outro dia, sete dias fechados); não informado não limita', () => {
    for (const s of [semana(840, 1080), semana(540, 720, [6]), VAZIA]) {
      expect(jornada({ ...PRONTO, funcionamento: { definido: true, semana: s } })).toMatchObject({
        feito: false,
        causa: 'fora_do_funcionamento',
      });
    }
    // Encostar no limite não é interseção; um minuto em comum é.
    expect(jornada({ ...PRONTO, funcionamento: { definido: true, semana: semana(720, 900) } }).feito).toBe(false);
    expect(jornada({ ...PRONTO, funcionamento: { definido: true, semana: semana(715, 900) } }).feito).toBe(true);
    expect(jornada({ ...PRONTO, funcionamento: { definido: false } }).feito).toBe(true);
  });

  it('vários candidatos: nenhum profissional apontado; basta um deles servir', () => {
    const e = { ...PRONTO, profissionaisAtivos: ['ana', 'bia'], executores: ['ana', 'bia'], jornadas: new Map([['bia', MANHA]]) };
    expect(jornada(e)).toEqual({ chave: 'jornada', feito: true, causa: null, profissionalId: null });
  });

  it('CA-6: sem profissional ativo os cadastros voltam a pendente; a assinatura continua feita', () => {
    const d = decidirPassos({ ...PRONTO, profissionaisAtivos: [], executores: [] });
    expect(d.essenciais.map((p) => p.feito)).toEqual([true, false, false, false]);
    expect(d.configurado).toBe(false);
  });
});

describe('CA-7: situação da assinatura', () => {
  it.each(Object.keys(TABELA_CAPACIDADES) as SituacaoOperacional[])('%s', (situacao) => {
    const d = decidirPassos({ ...PRONTO, situacao });
    expect(d.essenciais.map((p) => p.chave)).toEqual(['assinatura', 'profissional', 'servico', 'jornada']);
    expect(d.essenciais[0]).toEqual({
      chave: 'assinatura',
      feito: situacao !== 'sem_assinatura' && situacao !== 'pendente',
      causa: situacao === 'pendente' ? 'assinatura_pendente' : null,
      profissionalId: null,
    });
    expect(d.recomendados).toEqual([]);
    expect(d.configurado).toBe(true);
    // Entre os estados em que se pode configurar, tudo feito implica agendar permitido. A volta só não vale em
    // `sem_assinatura`, que recebe reservas com o pagamento ainda por informar.
    const { configurar, agendar } = TABELA_CAPACIDADES[situacao];
    if (configurar) expect(d.essenciais.every((p) => p.feito)).toBe(agendar && situacao !== 'sem_assinatura');
  });
});

describe('recomendados (RN-19)', () => {
  it('todos pendentes, na ordem, e o que falta no perfil', () => {
    const d = decidirPassos(NOVO);
    expect(d.recomendados).toEqual(['perfil', 'funcionamento', 'fotos']);
    expect(d.faltaNoPerfil).toEqual(['descricao', 'endereco', 'contato']);
  });

  it('nenhum pendente com tudo atendido; cada fato isolado reabre só o seu', () => {
    expect(decidirPassos(PRONTO).recomendados).toEqual([]);
    expect(decidirPassos({ ...PRONTO, fatos: { ...PRONTO.fatos, temFoto: false } }).recomendados).toEqual(['fotos']);
    expect(decidirPassos({ ...PRONTO, funcionamento: { definido: false } }).recomendados).toEqual(['funcionamento']);
    const semContato = decidirPassos({ ...PRONTO, fatos: { ...PRONTO.fatos, temContato: false } });
    expect(semContato).toMatchObject({ recomendados: ['perfil'], faltaNoPerfil: ['contato'] });
  });
});
