/** @vitest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CopiarLink } from './CopiarLink';

// D-054 CA-19, V-11, V-12.
const URL_ = 'https://agenda.exemplo.com.br/studio-aurora';
const FALHA = 'Não foi possível copiar. Selecione o endereço e copie.';

function definirApi(valor: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value: valor, configurable: true });
}
afterEach(() => {
  definirApi(undefined);
});

describe('CopiarLink', () => {
  it('no servidor só há a região viva vazia: nenhum botão sem JavaScript', () => {
    const html = renderToStaticMarkup(<CopiarLink endereco={URL_} />);
    expect(html).not.toContain('<button');
    expect(html).toMatch(/<p role="status" aria-live="polite"[^>]*><\/p>/);
  });

  it('copia o endereço exato, anuncia e mantém o foco e o rótulo', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    definirApi({ writeText });
    render(<CopiarLink endereco={URL_} />);
    const botao = screen.getByRole('button', { name: 'Copiar link' });
    expect(screen.getByRole('status').textContent).toBe('');
    expect(botao.compareDocumentPosition(screen.getByRole('status')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    botao.focus();
    fireEvent.click(botao);
    expect(await screen.findByText('Link copiado.')).toBe(screen.getByRole('status'));
    expect(writeText).toHaveBeenCalledExactlyOnceWith(URL_);
    expect(document.activeElement).toBe(botao);
    expect(botao.textContent).toBe('Copiar link');
  });

  it('esvazia a mensagem antes de cada tentativa', async () => {
    let resolver: () => void = () => {};
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockImplementationOnce(() => new Promise<void>((r) => (resolver = r)));
    definirApi({ writeText });
    render(<CopiarLink endereco={URL_} />);
    fireEvent.click(screen.getByRole('button'));
    await screen.findByText('Link copiado.');
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('status').textContent).toBe('');
    resolver();
    await screen.findByText('Link copiado.');
  });

  it.each([
    ['recusada', { writeText: () => Promise.reject(new Error('NotAllowedError')) }],
    ['ausente', undefined],
  ])('área de transferência %s → anuncia a falha', async (_nome, api) => {
    definirApi(api);
    render(<CopiarLink endereco={URL_} />);
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByText(FALHA)).toBe(screen.getByRole('status'));
  });
});
