import { describe, expect, it } from 'vitest';

import { siteConfig } from '@/lib/site';

import { descricaoDaPagina, metadadosDoSalao, tituloDaPagina } from './metadados';
import type { DadosDeDivulgacao } from './metadados';

// D-052 CA-4, CA-5, CA-7 e CA-2 (canonical recebido): textos exatos das RN-6 a RN-9.

const endereco = { logradouro: 'Rua A', numero: '10', complemento: null, bairro: 'Centro', cidade: 'Salvador', uf: 'BA', cep: '40000000' };
const d = (sobre: Partial<DadosDeDivulgacao> = {}): DadosDeDivulgacao => ({ nome: 'Studio Lua', descricao: null, endereco, disponivel: true, ...sobre });

describe('CA-4: título', () => {
  it.each([
    ['com cidade', d(), 'Studio Lua em Salvador/BA · Agende online'],
    ['sem endereço', d({ endereco: null }), 'Studio Lua · Agende online'],
    ['indisponível', d({ disponivel: false }), 'Studio Lua em Salvador/BA'],
    ['indisponível sem endereço', d({ disponivel: false, endereco: null }), 'Studio Lua'],
    ['70 caracteres ainda têm a cidade', d({ nome: 'n'.repeat(39) }), `${'n'.repeat(39)} em Salvador/BA · Agende online`],
    ['71 caracteres perdem a cidade', d({ nome: 'n'.repeat(40) }), `${'n'.repeat(40)} · Agende online`],
    ['o nome nunca é cortado', d({ nome: 'n'.repeat(80) }), `${'n'.repeat(80)} · Agende online`],
  ])('%s', (_n, dados, esperado) => {
    expect(tituloDaPagina(dados)).toBe(esperado);
  });
  it('emoji conta como um caractere no limite', () => {
    expect(tituloDaPagina(d({ nome: `${'n'.repeat(38)}💅` }))).toContain('em Salvador/BA');
  });
});

describe('CA-5: descrição', () => {
  it('ausente: texto padrão com e sem endereço, disponível ou não', () => {
    expect(descricaoDaPagina(d())).toBe('Agende seu horário online: Studio Lua, Centro, Salvador/BA.');
    expect(descricaoDaPagina(d({ endereco: null, descricao: ' \n ' }))).toBe('Agende seu horário online: Studio Lua.');
    expect(descricaoDaPagina(d({ disponivel: false }))).toBe('Conheça Studio Lua, Centro, Salvador/BA.');
    expect(descricaoDaPagina(d({ disponivel: false, endereco: null }))).toBe('Conheça Studio Lua.');
  });
  it('quebras de linha e espaços viram um espaço; aspas, < e & passam sem alteração', () => {
    expect(descricaoDaPagina(d({ descricao: '  Corte\r\n\n e   "cor"\t<b> & mais ' }))).toBe('Corte e "cor" <b> & mais');
  });
  it('160 exatos não são cortados; 1.000 caracteres cortam em fim de palavra com "…"', () => {
    expect(descricaoDaPagina(d({ descricao: 'a'.repeat(160) }))).toBe('a'.repeat(160));
    const r = descricaoDaPagina(d({ descricao: 'palavra '.repeat(125) }));
    expect(r).toBe(`${'palavra '.repeat(19)}palavra…`);
    expect(r.length).toBeLessThanOrEqual(160);
  });
  it('palavra completa no limite é mantida; palavra partida recua ao espaço', () => {
    expect(descricaoDaPagina(d({ descricao: `${'a'.repeat(159)} ${'b'.repeat(20)}` }))).toBe(`${'a'.repeat(159)}…`);
    expect(descricaoDaPagina(d({ descricao: `${'a'.repeat(150)} ${'b'.repeat(20)}` }))).toBe(`${'a'.repeat(150)}…`);
  });
  it('emoji composto na posição do corte não é partido', () => {
    const familia = '👩‍👩‍👧‍👦';
    expect(descricaoDaPagina(d({ descricao: `${'a'.repeat(155)}${familia}${'b'.repeat(20)}` }))).toBe(`${'a'.repeat(155)}…`);
    const r = descricaoDaPagina(d({ descricao: `${'a'.repeat(148)}${familia}${'b'.repeat(20)}` }));
    expect(r).toBe(`${'a'.repeat(148)}${familia}…`);
    expect(r).toHaveLength(160);
  });
  it('o texto padrão passa pelo mesmo corte', () => {
    const r = descricaoDaPagina(d({ nome: 'n'.repeat(80), endereco: { ...endereco, bairro: 'b'.repeat(60) } }));
    expect(r.length).toBeLessThanOrEqual(160);
    expect(r.endsWith('…')).toBe(true);
  });
});

describe('metadadosDoSalao (RN-2, RN-9; CA-7)', () => {
  const urls = { pagina: 'https://exemplo.test/studio-lua', imagem: 'https://exemplo.test/studio-lua/previa.jpg' };
  it('Open Graph e cartão grande completos, sem robots quando disponível', () => {
    const title = 'Studio Lua em Salvador/BA · Agende online';
    const description = 'Agende seu horário online: Studio Lua, Centro, Salvador/BA.';
    const alt = `Prévia da página de Studio Lua · ${siteConfig.name}`;
    expect(metadadosDoSalao(d(), urls)).toEqual({
      title,
      description,
      alternates: { canonical: urls.pagina },
      openGraph: {
        type: 'website',
        locale: 'pt_BR',
        siteName: siteConfig.name,
        url: urls.pagina,
        title,
        description,
        images: [{ url: urls.imagem, width: 1200, height: 630, type: 'image/jpeg', alt }],
      },
      twitter: { card: 'summary_large_image', title, description, images: [{ url: urls.imagem, alt }] },
    });
  });
  it('indisponível: noindex, follow', () => {
    expect(metadadosDoSalao(d({ disponivel: false }), urls).robots).toEqual({ index: false, follow: true });
  });
});
