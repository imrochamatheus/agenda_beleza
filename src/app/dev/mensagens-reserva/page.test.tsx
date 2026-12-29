/** @vitest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import DemonstracaoMensagensReserva, { dynamic, generateMetadata } from './page';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('página /dev/mensagens-reserva', () => {
  it('force-dynamic; metadados só com a vitrine ligada', () => {
    expect(dynamic).toBe('force-dynamic');
    vi.stubEnv('VITRINE_COMPONENTES', 'true');
    expect(generateMetadata().robots).toEqual({ index: false, follow: false });
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VITRINE_COMPONENTES', 'false');
    expect(generateMetadata()).toEqual({});
  });

  it('desligada → 404 sem ler os parâmetros', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VITRINE_COMPONENTES', 'false');
    const lidos = vi.fn();
    const searchParams = { then: () => lidos() } as unknown as Promise<Record<string, string>>;
    await expect(DemonstracaoMensagensReserva({ searchParams })).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
    expect(lidos).not.toHaveBeenCalled();
  });

  it('ligada: 5 tipos × 7 estados e os dois lembretes desviados, com um único h2 e a falha destacada por texto', async () => {
    vi.stubEnv('VITRINE_COMPONENTES', 'true');
    render(await DemonstracaoMensagensReserva({ searchParams: Promise.resolve({}) }));
    expect(screen.getAllByRole('heading', { level: 2, name: 'Mensagens para a cliente' })).toHaveLength(1);
    expect(screen.getAllByRole('listitem').filter((li) => li.getAttribute('data-estado') !== null)).toHaveLength(37);
    expect(screen.getByText('Cancelamento enviado por e-mail')).toBeTruthy();
    expect(screen.getByText('Falha ao enviar convite de avaliação por e-mail')).toBeTruthy();
    expect(screen.getByText('Link de avaliação indisponível.')).toBeTruthy();
    expect(screen.getByText('Lembrete enviado por WhatsApp')).toBeTruthy();
    expect(screen.getByText('Lembrete enviado por e-mail')).toBeTruthy();
    expect(screen.getByText('Este aviso não é mais enviado por WhatsApp.')).toBeTruthy();
    expect(screen.getByText('A cliente não tem e-mail cadastrado. Avise por telefone.')).toBeTruthy();
    expect(screen.getByText(/O limite de lembretes por WhatsApp deste mês acabou/)).toBeTruthy();
    expect(screen.getByText('A cliente ainda não autorizou lembretes.')).toBeTruthy();
    // D-050: a substituição também vem de cancelamento de item; o rótulo não fala só em remarcação.
    expect(screen.getByText('Cancelamento substituído por alteração posterior')).toBeTruthy();
    expect(screen.queryByText(/por remarcação posterior/)).toBeNull();
  });

  it('?vista=vazia mostra o estado sem mensagens', async () => {
    vi.stubEnv('VITRINE_COMPONENTES', 'true');
    render(await DemonstracaoMensagensReserva({ searchParams: Promise.resolve({ vista: 'vazia' }) }));
    expect(screen.getByText('Nenhuma mensagem para a cliente nesta reserva.')).toBeTruthy();
  });
});
