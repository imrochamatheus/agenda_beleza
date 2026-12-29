import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { AVISO_PROVISORIO, DOCUMENTOS } from './termos-documentos';
import { FINALIDADES, TEXTOS_CONSENTIMENTO, VERSAO_COM_LEMBRETE, VERSAO_TERMOS, VIGENCIA_TERMOS } from './termos';

/**
 * Guarda por versão (D-023 A-6, CA-17). Para mudar QUALQUER texto de src/config/termos.ts ou
 * termos-documentos.ts: 1) altere VERSAO_TERMOS; 2) rode este teste, copie o hash calculado da
 * mensagem de falha e acrescente uma nova entrada abaixo. Não altere a entrada de versões antigas.
 */
const HASHES_POR_VERSAO: Record<string, string> = {
  '2026-11-21-provisorio': 'cc355434d3fdeaf007111c69e513cb766c7d45d4bf5b04f13394e20cbce97a0a',
  '2026-12-29-provisorio': 'ea18b08c36b6444d67805945610e50349cbcb2f430c59625abe6bb15c8d44ecc',
  '2026-12-30-provisorio': '7417c0179dc9d92655d780e1c92c36836ef03c080d479d35e0163922d8316261',
  '2026-12-31-provisorio': '72f641fd8b961b0f75fca9c61d0f09f0d28b320466a709eaf2ebfcfda26857f6',
};

function canonico(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonico);
  if (v !== null && typeof v === 'object') {
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, canonico((v as Record<string, unknown>)[k])]),
    );
  }
  return v;
}

function hashDosTextos(): string {
  const json = JSON.stringify(canonico({ TEXTOS_CONSENTIMENTO, DOCUMENTOS, AVISO_PROVISORIO }));
  return createHash('sha256').update(json).digest('hex');
}

describe('versão dos termos (CA-17)', () => {
  it('VERSAO_TERMOS segue o formato e VIGENCIA_TERMOS é uma data de calendário', () => {
    expect(VERSAO_TERMOS).toMatch(/^[a-z0-9._-]{1,40}$/);
    expect(VIGENCIA_TERMOS).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('o mapa de hashes tem a versão vigente, chaves válidas e hashes SHA-256 hex', () => {
    expect(Object.keys(HASHES_POR_VERSAO)).toContain(VERSAO_TERMOS);
    for (const [versao, hash] of Object.entries(HASHES_POR_VERSAO)) {
      expect(versao).toMatch(/^[a-z0-9._-]{1,40}$/);
      expect(hash).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('o hash dos textos bate com o registrado para a versão vigente', () => {
    expect(
      hashDosTextos(),
      `Os textos mudaram sem nova versão. Mude VERSAO_TERMOS e registre o hash ${hashDosTextos()} em HASHES_POR_VERSAO.`,
    ).toBe(HASHES_POR_VERSAO[VERSAO_TERMOS]);
  });

  it('o hash muda quando um texto muda (sanidade do canônico)', () => {
    const antes = hashDosTextos();
    const original = TEXTOS_CONSENTIMENTO.mensagens_reserva;
    (TEXTOS_CONSENTIMENTO as Record<string, unknown>).mensagens_reserva = [...original, ' x'];
    try {
      expect(hashDosTextos()).not.toBe(antes);
    } finally {
      (TEXTOS_CONSENTIMENTO as Record<string, unknown>).mensagens_reserva = original;
    }
    expect(hashDosTextos()).toBe(antes);
  });
});

describe('textos das finalidades', () => {
  it('há um texto não vazio por finalidade', () => {
    expect(Object.keys(TEXTOS_CONSENTIMENTO).sort()).toEqual([...FINALIDADES].sort());
    for (const f of FINALIDADES) expect(TEXTOS_CONSENTIMENTO[f].length).toBeGreaterThan(0);
  });

  it('mensagens_reserva cita Termos, Privacidade e as mensagens da reserva (RN-2)', () => {
    const partes = TEXTOS_CONSENTIMENTO.mensagens_reserva;
    const links = partes.filter((p) => typeof p !== 'string').map((p) => (p as { link: string }).link);
    expect(links).toEqual(['termos', 'privacidade']);
    const texto = partes.map((p) => (typeof p === 'string' ? p : p.texto)).join('');
    for (const termo of ['WhatsApp', 'e-mail', 'lembrete', 'remarcação', 'cancelamento']) expect(texto).toContain(termo);
  });
});

describe('D-056 CA-23: o lembrete nos textos', () => {
  it('Termos e Privacidade citam o lembrete junto das outras mensagens da reserva', () => {
    for (const doc of ['termos', 'privacidade'] as const) {
      expect(JSON.stringify(DOCUMENTOS[doc]), doc).toMatch(/lembrete do horário,? por WhatsApp ou e-mail/);
    }
  });

  it('D-056 CB-17: cada aviso com o seu canal, e o e-mail entre os dados coletados e apagados', () => {
    const texto = (f: keyof typeof TEXTOS_CONSENTIMENTO) => TEXTOS_CONSENTIMENTO[f].map((p) => (typeof p === 'string' ? p : p.texto)).join('');
    expect(texto('mensagens_reserva')).toBe(
      'Li e aceito os Termos de Uso e a Política de Privacidade, e concordo em receber o lembrete do meu horário por WhatsApp ou e-mail e os avisos de remarcação e cancelamento por e-mail.',
    );
    expect(texto('convite_avaliacao')).toContain('um convite por e-mail para avaliar o salão');
    const secao = (doc: 'termos' | 'privacidade', id: string) => {
      const s = DOCUMENTOS[doc].secoes.find((x) => x.id === id);
      return [s?.titulo, ...(s?.paragrafos ?? [])].join('\n');
    };
    expect(secao('termos', 'reservas')).toContain('A reserva fica confirmada quando a tela de confirmação é exibida.');
    expect(secao('termos', 'reservas')).toContain('se houver e-mail no seu cadastro, você será avisada por ele');
    expect(secao('termos', 'mensagens')).toContain('Mensagens sobre a reserva');
    expect(secao('termos', 'mensagens')).toContain('avisos de remarcação e cancelamento, por e-mail');
    expect(secao('privacidade', 'dados-coletados')).toContain('seu nome, seu número de WhatsApp e seu e-mail');
    expect(secao('privacidade', 'seus-direitos')).toContain('apaga seu nome, seu telefone e seu e-mail');
  });

  it('VERSAO_COM_LEMBRETE é uma data, vale para a versão vigente e não para as anteriores a ela', () => {
    expect(VERSAO_COM_LEMBRETE).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(VERSAO_TERMOS >= VERSAO_COM_LEMBRETE).toBe(true);
    expect('2026-12-29-provisorio' >= VERSAO_COM_LEMBRETE).toBe(false);
  });
});

describe('D-057 RN-17: os documentos dizem que o e-mail é coletado', () => {
  const secao = (doc: 'termos' | 'privacidade', id: string) => DOCUMENTOS[doc].secoes.find((s) => s.id === id)!.paragrafos.join(' ');
  it('coleta, finalidade e anonimização; sem conta', () => {
    expect(secao('termos', 'reservas')).toContain('seu nome, seu número de WhatsApp e seu e-mail. Não é preciso criar conta.');
    expect(secao('privacidade', 'dados-coletados')).toContain('coletamos seu nome, seu número de WhatsApp e seu e-mail.');
    expect(secao('privacidade', 'dados-coletados')).toContain('Não há conta de cliente.');
    expect(secao('privacidade', 'finalidades')).toContain('serve para o salão entrar em contato com você');
    expect(secao('privacidade', 'seus-direitos')).toContain('apaga seu nome, seu telefone e seu e-mail');
    expect(VIGENCIA_TERMOS).toBe('2026-12-31');
  });
});

describe('CA-4: nenhuma cópia literal da versão fora do config', () => {
  const RAIZ = fileURLToPath(new URL('../', import.meta.url));
  function listar(pasta: string): string[] {
    return readdirSync(pasta, { withFileTypes: true }).flatMap((e) => {
      const caminho = join(pasta, e.name);
      if (e.isDirectory()) return e.name === 'generated' ? [] : listar(caminho);
      return /\.(ts|tsx|css)$/.test(e.name) ? [caminho] : [];
    });
  }

  it('só src/config/termos.ts e os testes contêm o literal', () => {
    const com = listar(RAIZ)
      .map((c) => relative(RAIZ, c).split(sep).join('/'))
      .filter((r) => !/\.test\.(ts|tsx)$/.test(r))
      .filter((r) => readFileSync(join(RAIZ, r), 'utf8').includes(VERSAO_TERMOS));
    expect(com).toEqual(['config/termos.ts']);
  });
});
