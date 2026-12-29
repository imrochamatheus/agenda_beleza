import { describe, expect, it } from 'vitest';

import { linkUtilizavel, montarContato } from './contato';
import type { DadosDeContato } from './contato';

const base: DadosDeContato = {
  salaoWhatsapp: '+5511912345678',
  salaoTelefone: '+551133334444',
  slugAtual: 'studio-terra',
  appUrl: 'https://plim.exemplo/',
  link: null,
};
const LINK = 'https://plim.exemplo/r/abc';

describe('montarContato (D-056 E-4, CB-10)', () => {
  it.each([
    ['WhatsApp do salão', {}, '(11) 91234-5678'],
    ['sem WhatsApp, o telefone', { salaoWhatsapp: null }, '(11) 3333-4444'],
    ['sem número, a página pública', { salaoWhatsapp: null, salaoTelefone: null }, 'https://plim.exemplo/studio-terra'],
    ['sem número nem slug, o site', { salaoWhatsapp: null, salaoTelefone: null, slugAtual: null }, 'https://plim.exemplo'],
    ['número e link', { link: LINK }, `(11) 91234-5678 ou mude pelo link ${LINK}`],
    ['sem número e com link, só o link', { salaoWhatsapp: null, salaoTelefone: null, link: LINK }, LINK],
  ])('%s', (_n, o, esperado) => {
    expect(montarContato({ ...base, ...o })).toBe(esperado);
  });
});

describe('linkUtilizavel (D-056 E-5, CB-11)', () => {
  it('aceita http(s)', () => {
    expect(linkUtilizavel(LINK)).toBe(LINK);
    expect(linkUtilizavel('http://localhost:3000/x')).toBe('http://localhost:3000/x');
  });

  it.each([null, undefined, '', '  ', 'abc', 'javascript:alert(1)', 'ftp://x/y', 'https://x.test/a\nb', 42])('%j conta como sem link', (v) => {
    expect(linkUtilizavel(v)).toBeNull();
  });
});
