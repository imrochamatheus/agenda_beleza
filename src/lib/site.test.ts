import { describe, expect, it } from 'vitest';

import { siteConfig } from './site';

describe('siteConfig', () => {
  it('define a marca, o idioma pt-BR e uma descrição', () => {
    expect(siteConfig.name).toBe('Plim');
    expect(siteConfig.locale).toBe('pt-BR');
    expect(siteConfig.description).toBe('Agendamento online para salões de beleza.');
  });

  it('define o título e a descrição da página inicial, com os três públicos (D-053)', () => {
    expect(siteConfig.inicio.titulo).toBe('Tocou, plim, marcou.');
    expect(siteConfig.inicio.descricao).toBe(
      'Agenda online para salão, barbearia e studio. Cada cliente marca pelo celular, sem choque de horário.',
    );
    expect(siteConfig.nomeCompleto).toBe('Plim, marcou!');
    expect(siteConfig.confirmacao).toBe('Plim, marcado!');
  });

  it('roda no ambiente node no projeto unit (CA-10)', () => {
    expect(typeof window).toBe('undefined');
    expect(typeof document).toBe('undefined');
  });
});
