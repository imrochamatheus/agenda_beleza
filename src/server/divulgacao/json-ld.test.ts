import { describe, expect, it } from 'vitest';

import type { PerfilPublico } from '@/server/repos/publico';
import { montarSemana } from '@/server/semana/montagem';

import { montarJsonLd, serializarJsonLd } from './json-ld';

// D-052 CA-12, CA-13, CA-15. Horas de parede: rode também com TZ=UTC e TZ=America/Sao_Paulo.

const URL_PAGINA = 'https://exemplo.test/studio-lua';
const vazio: PerfilPublico = {
  nome: 'Studio Lua',
  descricao: null,
  endereco: null,
  telefoneE164: null,
  whatsappE164: null,
  instagram: null,
  meiosPagamento: [],
  comodidades: [],
  funcionamento: null,
};
const semNota = { total: 0, media: null };
const montar = (perfil: Partial<PerfilPublico> = {}, resto: Partial<Parameters<typeof montarJsonLd>[0]> = {}) =>
  montarJsonLd({ url: URL_PAGINA, perfil: { ...vazio, ...perfil }, fotos: [], avaliacoes: semNota, ...resto });
type Horario = { dayOfWeek: string; opens: string; closes: string };
const horarios = (linhas: { diaSemana: number; inicioMin: number; fimMin: number }[]) =>
  (montar({ funcionamento: montarSemana(linhas as never) }).openingHoursSpecification as Horario[]).map((h) => [
    h.dayOfWeek.replace('https://schema.org/', ''),
    h.opens,
    h.closes,
  ]);

describe('CA-12: campos', () => {
  it('só o nome: tipo, nome e URL', () => {
    expect(montar({ descricao: '' })).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BeautySalon',
      '@id': URL_PAGINA,
      name: 'Studio Lua',
      url: URL_PAGINA,
    });
  });

  it('perfil completo', () => {
    const o = montar(
      {
        descricao: 'Linha 1\nLinha 2',
        endereco: { logradouro: 'Rua A', numero: '10', complemento: 'Sala 2', bairro: 'Centro', cidade: 'Salvador', uf: 'BA', cep: '40000123' },
        telefoneE164: '+557134567890',
        whatsappE164: '+5571999998888',
        instagram: 'studiolua',
        meiosPagamento: ['pix', 'dinheiro'] as never,
        comodidades: ['wifi'],
      },
      {
        fotos: [
          { id: '1', url: '/api/fotos/1', alt: 'a', largura: 1, altura: 1 },
          { id: '2', url: 'https://cdn.exemplo.test/2.webp', alt: 'b', largura: 1, altura: 1 },
        ],
        avaliacoes: { total: 3, media: 4.3 },
      },
    );
    expect(o).toMatchObject({
      description: 'Linha 1\nLinha 2',
      image: ['https://exemplo.test/api/fotos/1', 'https://cdn.exemplo.test/2.webp'],
      telephone: '+557134567890',
      address: {
        '@type': 'PostalAddress',
        streetAddress: 'Rua A, 10, Sala 2 - Centro',
        addressLocality: 'Salvador',
        addressRegion: 'BA',
        postalCode: '40000-123',
        addressCountry: 'BR',
      },
      sameAs: ['https://www.instagram.com/studiolua'],
      amenityFeature: [{ '@type': 'LocationFeatureSpecification', value: true }],
      aggregateRating: { '@type': 'AggregateRating', ratingValue: 4.3, reviewCount: 3, bestRating: 5, worstRating: 1 },
    });
    expect(String(o.paymentAccepted).split(', ')).toHaveLength(2);
    expect(JSON.stringify(o)).not.toMatch(/null|5571999998888/);
  });

  it('endereço sem complemento', () => {
    const o = montar({ endereco: { logradouro: 'Rua A', numero: 's/n', complemento: null, bairro: 'Centro', cidade: 'X', uf: 'BA', cep: '40000123' } });
    expect((o.address as { streetAddress: string }).streetAddress).toBe('Rua A, s/n - Centro');
  });
});

describe('CA-13: funcionamento', () => {
  it('não informado: ausente; sete dias fechados: sete itens fechados', () => {
    expect(montar()).not.toHaveProperty('openingHoursSpecification');
    expect(horarios([])).toEqual(
      ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => [d, '00:00', '00:00']),
    );
  });
  it('dois intervalos no dia: dois itens; 24:00 vira 23:59', () => {
    const h = horarios([
      { diaSemana: 0, inicioMin: 1080, fimMin: 1440 },
      { diaSemana: 1, inicioMin: 545, fimMin: 720 },
      { diaSemana: 1, inicioMin: 780, fimMin: 1080 },
    ]);
    expect(h).toHaveLength(8);
    expect(h.filter(([d]) => d === 'Monday')).toEqual([['Monday', '09:05', '12:00'], ['Monday', '13:00', '18:00']]);
    expect(h.at(-1)).toEqual(['Sunday', '18:00', '23:59']);
  });
});

describe('CA-15: serialização inerte', () => {
  it('não contém "<" e o JSON devolve o texto original', () => {
    const descricao = '</script><script>alert(1)</script><!-- "aspas" \\u003c &';
    const t = serializarJsonLd(montar({ descricao }));
    expect(t).not.toContain('<');
    expect(JSON.parse(t).description).toBe(descricao);
  });
});
