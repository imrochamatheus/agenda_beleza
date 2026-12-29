import { describe, expect, it } from 'vitest';

import { mesCivil } from './limite-lembretes';

const mes = (iso: string, fuso: string) => {
  const m = mesCivil(new Date(iso), fuso);
  return [m.de.toISOString(), m.ate.toISOString()];
};

// Roda também com TZ=UTC e TZ=America/Sao_Paulo: o fuso do processo não pode mudar nada.
describe('mesCivil (D-056 CB-7)', () => {
  it.each([
    ['America/Sao_Paulo', '03'],
    ['America/Manaus', '04'],
    ['America/Noronha', '02'],
  ])('%s: vira à meia-noite local, não à do UTC', (fuso, hora) => {
    const novembro = [`2026-11-01T${hora}:00:00.000Z`, `2026-12-01T${hora}:00:00.000Z`];
    const virada = Date.parse(novembro[1]);
    expect(mes(new Date(virada - 1).toISOString(), fuso)).toEqual(novembro);
    expect(mes(novembro[1], fuso)).toEqual([novembro[1], `2027-01-01T${hora}:00:00.000Z`]);
  });

  it('dezembro termina em janeiro do ano seguinte', () => {
    expect(mes('2026-12-31T23:00:00Z', 'America/Sao_Paulo')).toEqual(['2026-12-01T03:00:00.000Z', '2027-01-01T03:00:00.000Z']);
  });
});
