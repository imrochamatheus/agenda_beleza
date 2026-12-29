import { describe, expect, it } from 'vitest';

import { gerarToken } from '@/server/avaliacoes/token';

import { conferirTokenRemarcacao, gerarTokenRemarcacao, lerTokenRemarcacao } from './token';

const SEGREDO = 'segredo-de-teste-com-mais-de-32-caracteres';
const SALAO = '11111111-1111-4111-8111-111111111111';
const OUTRO = '22222222-2222-4222-8222-222222222222';
const RESERVA = '3f3e3d3c-3b3a-4938-8736-353433323130';

const vale = (t: unknown, salao = SALAO, segredo = SEGREDO) => {
  const lido = lerTokenRemarcacao(t);
  return lido !== null && conferirTokenRemarcacao(segredo, salao, lido);
};

describe('token de remarcação (D-058 RN-1, CA-1)', () => {
  const token = gerarTokenRemarcacao(SEGREDO, SALAO, RESERVA);

  it('64 caracteres base64url, determinístico, com o id da reserva', () => {
    expect(token).toMatch(/^[A-Za-z0-9_-]{64}$/);
    expect(gerarTokenRemarcacao(SEGREDO, SALAO.toUpperCase(), RESERVA.toUpperCase())).toBe(token);
    expect(lerTokenRemarcacao(token)!.reservaId).toBe(RESERVA);
    expect(vale(token)).toBe(true);
  });

  it('um caractere trocado em QUALQUER posição não vale', () => {
    for (let k = 0; k < token.length; k++) {
      const trocado = token.slice(0, k) + (token[k] === 'A' ? 'B' : 'A') + token.slice(k + 1);
      expect(vale(trocado), `posição ${k}`).toBe(false);
    }
  });

  it('outro salão, outro segredo e o MAC de outra reserva não valem', () => {
    expect(vale(token, OUTRO)).toBe(false);
    expect(vale(token, SALAO, `${SEGREDO}x`)).toBe(false);
    expect(vale(token.slice(0, 21) + gerarTokenRemarcacao(SEGREDO, SALAO, OUTRO).slice(21))).toBe(false);
  });

  it('o token de avaliação (43 caracteres) e textos malformados são recusados pelo formato', () => {
    const avaliacao = gerarToken(SEGREDO, SALAO, RESERVA);
    expect(avaliacao).toHaveLength(43);
    for (const t of [avaliacao, '', `${token}A`, token.slice(1), `${token.slice(1)}=`, `${token.slice(1)}\n`, null, undefined, 1, [token]]) {
      expect(lerTokenRemarcacao(t)).toBeNull();
    }
  });

  it('gerar com id malformado é erro de programação', () => {
    expect(() => gerarTokenRemarcacao(SEGREDO, SALAO, 'x')).toThrow(RangeError);
  });
});
