/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BlocoDivulgacao } from './BlocoDivulgacao';
import type { BlocoDivulgacaoProps } from './BlocoDivulgacao';

// D-052 CA-21, CA-26 e web-design §5: link, cópia anunciada, falha da cópia, downloads e aviso.

const URL_DO_LINK = 'https://exemplo.test/studio-bela';
const props: BlocoDivulgacaoProps = { url: URL_DO_LINK, qrSvg: '<svg role="img" aria-label="QR"></svg>', disponivel: true, hrefPng: '/q/png', hrefSvg: '/q/svg' };
const copia = (writeText: unknown) => vi.stubGlobal('navigator', { ...navigator, clipboard: writeText ? { writeText } : undefined });
const clicar = () => fireEvent.click(screen.getByRole('button', { name: 'Copiar link' }));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('BlocoDivulgacao', () => {
  it('link com a URL inteira como texto, QR, downloads e textos; sem aviso', () => {
    render(<BlocoDivulgacao {...props} />);
    const link = screen.getByRole('link', { name: URL_DO_LINK });
    expect([link.getAttribute('href'), link.textContent]).toEqual([URL_DO_LINK, URL_DO_LINK]);
    expect(screen.getByRole('img', { name: 'QR' })).toBeTruthy();
    for (const [nome, href] of [['Baixar PNG do QR code', '/q/png'], ['Baixar SVG do QR code', '/q/svg']]) {
      const a = screen.getByRole('link', { name: nome });
      expect([a.getAttribute('href'), a.hasAttribute('download')]).toEqual([href, true]);
    }
    expect(
      screen.getByText('Se você trocar o endereço, o QR code já impresso continua funcionando: o endereço antigo leva ao novo.'),
    ).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('copiar: põe exatamente o texto do link e anuncia, também no segundo clique', async () => {
    const writeText = vi.fn(async () => {});
    copia(writeText);
    render(<BlocoDivulgacao {...props} />);
    for (const vez of [1, 2]) {
      clicar();
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(vez));
      await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Link copiado.'));
    }
    expect(writeText).toHaveBeenCalledWith(URL_DO_LINK);
  });

  it.each([['negada', async () => Promise.reject(new Error('NotAllowed'))], ['sem a API', null]])(
    'cópia %s: orienta e seleciona o link',
    async (_n, writeText) => {
      copia(writeText);
      render(<BlocoDivulgacao {...props} />);
      clicar();
      await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Não foi possível copiar. Selecione o link acima e copie.'));
      expect(window.getSelection()!.toString()).toBe(URL_DO_LINK);
    },
  );

  it('URL nova: o resultado anterior some', async () => {
    copia(async () => {});
    const { rerender } = render(<BlocoDivulgacao {...props} />);
    clicar();
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Link copiado.'));
    rerender(<BlocoDivulgacao {...props} url="https://exemplo.test/novo" />);
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('agendamento indisponível: aviso com links; link e downloads continuam', () => {
    render(<BlocoDivulgacao {...props} disponivel={false} />);
    expect(screen.getByText('sua página não está aceitando reservas')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'assinatura' }).getAttribute('href')).toBe('/painel/assinatura');
    expect(screen.getByRole('link', { name: 'serviço ativo com profissional' }).getAttribute('href')).toBe('/painel/servicos');
    expect(screen.getByRole('link', { name: URL_DO_LINK })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: /Baixar/ })).toHaveLength(2);
  });
});
