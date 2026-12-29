// Gera outfit-600.json (contornos, avanços e kerning) a partir do WOFF estático.
// uso: node gerar-outfit.mjs <opentype.js 1.3.4> <outfit-latin-600-normal.woff> <saida.json>
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const [ot, woff, saida] = process.argv.slice(2);
const opentype = createRequire(import.meta.url)(resolve(ot));
const bytes = readFileSync(woff);
const f = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const glifos = {};
const cps = Object.keys(f.tables.cmap.glyphIndexMap).map(Number).sort((a, b) => a - b);
for (const cp of cps) {
  // imprimíveis: sem controles, hífen condicional nem espaços especiais
  if (cp < 0x20 || (cp >= 0x7f && cp <= 0xa0) || cp === 0xad || (cp >= 0x300 && cp <= 0x36f) || (cp >= 0x2000 && cp <= 0x200f) || cp === 0xfeff || cp === 0xfffd) continue;
  const g = f.charToGlyph(String.fromCodePoint(cp));
  const d = g.path.commands.map((c) => c.type === 'Z' ? 'Z' : c.type === 'Q' ? `Q${c.x1} ${c.y1} ${c.x} ${c.y}` : c.type === 'C' ? `C${c.x1} ${c.y1} ${c.x2} ${c.y2} ${c.x} ${c.y}` : `${c.type}${c.x} ${c.y}`).join('');
  glifos[String.fromCodePoint(cp)] = [g.advanceWidth, d];
}
const kern = {};
const L = Object.keys(glifos).filter((c) => /[A-Za-z0-9.,'’&-]/.test(c));
for (const a of L) for (const b of L) {
  const k = f.getKerningValue(f.charToGlyph(a), f.charToGlyph(b));
  if (k) kern[a + b] = k;
}
writeFileSync(saida, JSON.stringify({ sha256: createHash('sha256').update(bytes).digest('hex'), unidades: f.unitsPerEm, ascendente: f.ascender, descendente: f.descender, glifos, kern }));
console.log(Object.keys(glifos).length, 'glifos', Object.keys(kern).length, 'pares', f.unitsPerEm, f.ascender, f.descender, f.tables.os2.sCapHeight, Object.keys(glifos).join(''));
