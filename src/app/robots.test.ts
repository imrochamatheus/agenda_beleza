import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import robots, { dynamic as dinamicoRobots } from './robots';
import sitemap, { dynamic as dinamicoSitemap } from './sitemap';

// D-052 CA-19 e R2-8, CA-1 (APP_URL lida na chamada).

beforeEach(() => {
  vi.stubEnv('DATABASE_URL', 'postgresql://u:s@localhost:5432/b');
  vi.stubEnv('APP_URL', 'https://exemplo.test');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

/** RFC 9309: vence a regra mais longa; em empate, Allow. `*` e `$` finais são especiais. */
function permitido(caminho: string): boolean {
  const { allow, disallow } = robots().rules as { allow: string[]; disallow: string[] };
  const maior = (regras: string[]) =>
    Math.max(
      -1,
      ...regras
        .filter((r) => {
          const fim = r.endsWith('$');
          const corpo = (fim ? r.slice(0, -1) : r).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
          return new RegExp(`^${corpo}${fim ? '$' : ''}`).test(caminho);
        })
        .map((r) => r.length),
    );
  return maior(allow) >= maior(disallow);
}

describe('robots.txt', () => {
  it.each(['/painel', '/painel/', '/painel?x=1', '/painel/agenda', '/admin', '/admin/saloes', '/api', '/api/health', '/api/painel/qr/png', '/dev/reserva'])(
    'bloqueia %s',
    (c) => expect(permitido(c)).toBe(false),
  );
  it.each(['/', '/studio-lua', '/studio-lua?s=1', '/studio-lua/previa.jpg', '/painel-da-beleza', '/apice', '/administra', '/devaneio', '/termos', '/api/fotos/abc'])(
    'libera %s',
    (c) => expect(permitido(c)).toBe(true),
  );
  it('aponta o sitemap por APP_URL, não cita páginas com token e é dinâmico', () => {
    expect(robots().sitemap).toBe('https://exemplo.test/sitemap.xml');
    expect(JSON.stringify(robots())).not.toMatch(/convite|avaliar|confirmar-email|redefinir-senha/);
    expect([dinamicoRobots, dinamicoSitemap]).toEqual(['force-dynamic', 'force-dynamic']);
  });
});

describe('sitemap.xml (R2-8)', () => {
  it('exatamente as três páginas fixas, nenhum salão', () => {
    expect(sitemap()).toEqual([
      { url: 'https://exemplo.test/' },
      { url: 'https://exemplo.test/termos' },
      { url: 'https://exemplo.test/privacidade' },
    ]);
  });
});
