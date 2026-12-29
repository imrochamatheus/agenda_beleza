import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

// D-056 CB-16 e CB-20: só o lembrete sai por WhatsApp. Lista fechada das frases e variáveis que diziam o
// contrário; não é um padrão genérico, para não reprovar textos legítimos. A página inicial é da D-053.
const RAIZ = join(process.cwd(), 'src');
const FRASES = [
  'Mensagens de WhatsApp',
  'mensagens de WhatsApp',
  'Mensagens por WhatsApp',
  'Nenhuma mensagem de WhatsApp',
  'Você receberá a confirmação por WhatsApp',
  'você será avisada pelo WhatsApp',
  'A cliente será avisada pelo WhatsApp',
  'convite por WhatsApp para avaliar',
  'receber por WhatsApp as mensagens da minha reserva',
  'confirmação, lembrete, remarcação e cancelamento',
  'uma nova mensagem por WhatsApp para esta cliente',
  'A cliente vai receber a confirmação',
  'será avisada se tiver aceitado as mensagens',
  'será avisada, se tiver aceitado as mensagens',
  'uma única mensagem',
];
const VARIAVEIS = /WHATSAPP_TEMPLATE_(CONFIRMACAO|REMARCACAO|CANCELAMENTO|CONVITE_AVALIACAO)/;

function arquivos(pasta: string): string[] {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((e) => {
    const caminho = join(pasta, e.name);
    if (e.isDirectory()) return e.name === 'generated' || e.name === '(inicio)' ? [] : arquivos(caminho);
    return /\.(ts|tsx|css)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [caminho] : [];
  });
}
const fontes = arquivos(RAIZ).map((c) => ({ nome: relative(RAIZ, c).split(sep).join('/'), texto: readFileSync(c, 'utf8') }));

describe('D-056: textos e variáveis dos avisos que deixaram o WhatsApp', () => {
  it.each(FRASES)('CB-20: "%s" não aparece no produto', (frase) => {
    expect(fontes.length).toBeGreaterThan(100);
    expect(fontes.filter((f) => f.texto.includes(frase)).map((f) => f.nome)).toEqual([]);
  });

  it('CB-16: as quatro variáveis de modelo antigas saíram do código, do .env.example e do README', () => {
    expect(fontes.filter((f) => VARIAVEIS.test(f.texto)).map((f) => f.nome)).toEqual([]);
    for (const doc of ['.env.example', 'README.md', 'docs/whatsapp-templates.md', 'docs/GUIA_TESTES_LOCAIS.md']) {
      expect(readFileSync(join(process.cwd(), doc), 'utf8'), doc).not.toMatch(VARIAVEIS);
    }
  });
});
