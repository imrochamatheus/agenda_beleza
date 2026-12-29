/** @vitest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { LinkBotao } from './LinkBotao';

it('é um <a> com as classes de botão e o href informado; `download` só quando pedido', () => {
  render(
    <>
      <LinkBotao href="/a?b=1">Ir</LinkBotao>
      <LinkBotao href="/x.png" download>
        Baixar
      </LinkBotao>
    </>,
  );
  const ir = screen.getByRole('link', { name: 'Ir' });
  expect(ir.getAttribute('href')).toBe('/a?b=1');
  expect(ir.className).not.toBe('');
  expect(ir.hasAttribute('download')).toBe(false);
  expect(screen.getByRole('link', { name: 'Baixar' }).hasAttribute('download')).toBe(true);
});
