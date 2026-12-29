import { describe, expect, it } from 'vitest';

import { TABELA_CAPACIDADES } from './capacidades';
import { decidirEstadoEfetivo } from './estado-efetivo';

const AGORA = new Date('2027-03-10T00:00:00Z');
const a = (estado: string, extra: { carenciaAte?: Date; acessoAte?: Date } = {}) => ({
  suspensoManualEm: null,
  assinatura: { estado, carenciaAte: extra.carenciaAte ?? null, acessoAte: extra.acessoAte ?? null },
});

describe('decidirEstadoEfetivo', () => {
  it('CA-6: manual prevalece', () => {
    const r = decidirEstadoEfetivo({ ...a('ativa'), suspensoManualEm: AGORA }, AGORA);
    expect(r).toMatchObject({ estado: 'manual', motivo: 'manual' });
    expect(r.capacidades).toMatchObject({ agendar: false, cancelar: true, leitura: true, configurar: false });
  });
  it('D-059 CA-1: sem assinatura configura mas não agenda, igual a pendente', () => {
    const r = decidirEstadoEfetivo({ suspensoManualEm: null, assinatura: null }, AGORA);
    expect(r.estado).toBe('sem_assinatura');
    expect(r.capacidades).toEqual({ leitura: true, configurar: true, agendar: false, cancelar: true, assinatura: true, lgpd: true });
    expect(TABELA_CAPACIDADES.sem_assinatura).toEqual(TABELA_CAPACIDADES.pendente);
  });
  it('D-059 CA-1: a tabela inteira, escrita aqui (as outras 7 situações não mudaram)', () => {
    const tudo = { leitura: true, configurar: true, agendar: true, cancelar: true, assinatura: true, lgpd: true };
    const configuravel = { ...tudo, agendar: false };
    const somenteLeitura = { ...configuravel, configurar: false };
    expect(TABELA_CAPACIDADES).toEqual({
      sem_assinatura: configuravel,
      pendente: configuravel,
      em_teste: tudo,
      ativa: tudo,
      em_carencia: tudo,
      cancelada: tudo,
      suspensa: somenteLeitura,
      encerrada: somenteLeitura,
      manual: somenteLeitura,
    });
  });
  it('D-059 RN-9: a suspensão manual prevalece também sem assinatura', () => {
    const r = decidirEstadoEfetivo({ suspensoManualEm: AGORA, assinatura: null }, AGORA);
    expect(r.estado).toBe('manual');
    expect(r.capacidades).toMatchObject({ configurar: false, agendar: false, cancelar: true });
  });
  it('CA-4: ativa agenda; suspensa e encerrada não; pendente configura mas não agenda', () => {
    expect(decidirEstadoEfetivo(a('ativa'), AGORA).capacidades.agendar).toBe(true);
    for (const e of ['suspensa', 'encerrada']) {
      const c = decidirEstadoEfetivo(a(e), AGORA).capacidades;
      expect(c).toMatchObject({ agendar: false, configurar: false, cancelar: true });
    }
    expect(decidirEstadoEfetivo(a('pendente'), AGORA).capacidades).toMatchObject({ agendar: false, configurar: true });
  });
  it('CA-5: cancelada vale até acesso_ate (exclusivo)', () => {
    const vigente = decidirEstadoEfetivo(a('cancelada', { acessoAte: new Date(AGORA.getTime() + 1) }), AGORA);
    expect(vigente).toMatchObject({ estado: 'cancelada', acessoAte: new Date(AGORA.getTime() + 1) });
    expect(vigente.capacidades.agendar).toBe(true);
    for (const acessoAte of [AGORA, undefined]) {
      const v = decidirEstadoEfetivo(a('cancelada', { acessoAte }), AGORA);
      expect(v).toMatchObject({ estado: 'encerrada', motivo: 'cancelada_vencida' });
      expect(v.capacidades.agendar).toBe(false);
    }
  });
  it('carência expõe carenciaAte; estado desconhecido é restritivo', () => {
    const c = new Date('2027-03-12T00:00:00Z');
    expect(decidirEstadoEfetivo(a('em_carencia', { carenciaAte: c }), AGORA).carenciaAte).toEqual(c);
    expect(decidirEstadoEfetivo(a('em_carencia'), AGORA).carenciaAte).toBeUndefined();
    expect(decidirEstadoEfetivo(a('xyz'), AGORA).capacidades).toEqual(TABELA_CAPACIDADES.encerrada);
  });
  it('devolve cópia da tabela', () => {
    const r = decidirEstadoEfetivo(a('ativa'), AGORA);
    r.capacidades.agendar = false;
    expect(TABELA_CAPACIDADES.ativa.agendar).toBe(true);
  });
});
