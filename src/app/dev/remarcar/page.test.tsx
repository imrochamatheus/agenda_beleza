/** @vitest-environment jsdom */
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { demonstrarRemarcacaoAcao } from './acoes';
import DemonstracaoRemarcar, { generateMetadata } from './page';
import { visaoDaVitrine } from './demonstracao';

afterEach(() => vi.unstubAllEnvs());

const abrir = async (q: Record<string, string> = {}) => render(await DemonstracaoRemarcar({ searchParams: Promise.resolve(q) })).container;
const dados = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe('/dev/remarcar', () => {
  it('404 com a vitrine desligada, e a ação não processa', async () => {
    vi.stubEnv('VITRINE_COMPONENTES', 'false');
    await expect(DemonstracaoRemarcar({ searchParams: Promise.resolve({}) })).rejects.toThrow();
    expect(generateMetadata()).toEqual({});
    expect(await demonstrarRemarcacaoAcao(null, new FormData())).toBeNull();
  });

  it('mostra o salão nas telas do agendamento e só a plataforma na recusa; nomes longos', async () => {
    vi.stubEnv('VITRINE_COMPONENTES', 'true');
    expect(generateMetadata()).toMatchObject({ robots: { index: false } });
    expect((await abrir()).textContent).toContain('Studio Bela');
    expect((await abrir({ vista: 'invalido' })).textContent).not.toContain('Studio Bela');
    expect((await abrir({ servicos: '3', nomes: 'longos', telefone: 'nao' })).textContent).toContain('Ana Carolina de Albuquerque Vasconcelos');
  });

  it('a ação só confere o pedido: sucesso, igual ao atual e pedido estranho', async () => {
    vi.stubEnv('VITRINE_COMPONENTES', 'true');
    const v = visaoDaVitrine({ vista: 'conferencia', servicos: 3, comTelefone: true, params: {}, agora: new Date() });
    if (v.tela !== 'conferencia') throw new Error(v.tela);
    const campos = Object.assign({ revisao: '0' }, ...v.envio.itens.map((i, k) => ({ [`i${k}`]: i.itemId, [`h${k}`]: i.valor })));
    expect(await demonstrarRemarcacaoAcao(null, dados(campos))).toMatchObject({ tela: 'sucesso' });
    const igual = { ...campos, h0: `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa_${v.atual.itens[0].inicioIso}` };
    expect(await demonstrarRemarcacaoAcao(null, dados(igual))).toMatchObject({ tela: 'conferencia', igual: true });
    expect(await demonstrarRemarcacaoAcao(null, dados({ revisao: '0' }))).toMatchObject({ tela: 'dia', mudou: true });
  });
});
