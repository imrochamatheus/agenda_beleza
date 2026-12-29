import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { TEXTO_CONFIRMACAO, TEXTOS_REMARCACAO } from './tipos';

const DIR = import.meta.dirname;
const FONTES = readdirSync(DIR).filter((n) => /\.ts$/.test(n) && !/\.test\.ts$/.test(n));
const ler = (n: string) => readFileSync(join(DIR, n), 'utf8');

describe('src/server/remarcacao-publica', () => {
  it.each(FONTES)('%s não importa next/* nem declara "use server"', (arquivo) => {
    expect(ler(arquivo)).not.toMatch(/from ['"]next(\/|['"])/);
    expect(ler(arquivo)).not.toMatch(/^['"]use server['"]/m);
  });

  it('tipos.ts só importa configuração em runtime (client-safe)', () => {
    expect(ler('tipos.ts').match(/^import (?!type).*$/gm)).toEqual([expect.stringContaining("'@/config/remarcacao'"), expect.stringContaining("'@/lib/site'")]);
  });

  it('os textos seguem os limites da configuração e não usam travessão', () => {
    expect(TEXTO_CONFIRMACAO).toBe('Plim, marcado!');
    expect(TEXTOS_REMARCACAO.mudarTexto).toBe('Você pode remarcar até 2 horas antes do horário marcado.');
    expect(TEXTOS_REMARCACAO.soConsulta.prazo).toContain('menos de 2 horas');
    expect(TEXTOS_REMARCACAO.soConsulta.limite_diario).toContain('5 vezes hoje');
    expect(TEXTOS_REMARCACAO.reescolhaUm('14:00', 'Corte', null)).toBe(
      'O horário das 14:00 de Corte não está mais livre. Seu agendamento continua como estava.',
    );
    const textos = Object.values(TEXTOS_REMARCACAO).map((t) => (typeof t === 'function' ? (t as (...a: string[]) => string)('A', 'B', 'C', 'D') : JSON.stringify(t)));
    expect(textos.join('\n')).not.toMatch(/[—–]/);
  });
});
