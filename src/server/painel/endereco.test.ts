import { describe, expect, it } from 'vitest';

import { enderecoDoSalao } from './endereco';

// D-054 CA-18: origem de APP_URL + slug; inválida → caminho relativo, sem lançar.
describe('enderecoDoSalao', () => {
  it.each([
    ['https://agenda.exemplo.com.br', 'https://agenda.exemplo.com.br/studio-aurora'],
    ['https://agenda.exemplo.com.br/', 'https://agenda.exemplo.com.br/studio-aurora'],
    ['http://localhost:3000/qualquer?x=1#y', 'http://localhost:3000/studio-aurora'],
  ])('%s', (appUrl, texto) => {
    expect(enderecoDoSalao(appUrl, 'studio-aurora')).toEqual({ texto, absoluto: true });
  });

  it.each([undefined, '', 'agenda.exemplo.com.br', 'javascript:alert(1)', 'ftp://exemplo.com', '//exemplo.com'])(
    'inválida (%s) → relativo',
    (appUrl) => {
      expect(enderecoDoSalao(appUrl, 'studio-aurora')).toEqual({ texto: '/studio-aurora', absoluto: false });
    },
  );
});
