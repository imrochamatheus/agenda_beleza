import sharp from 'sharp';
import { afterEach, expect, it, vi } from 'vitest';

import { GET } from './route';

const pedir = (q = '') => GET(new Request(`http://localhost/dev/previa${q}`));

afterEach(() => {
  vi.unstubAllEnvs();
});

it('404 sem a vitrine', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('VITRINE_COMPONENTES', 'false');
  expect((await pedir()).status).toBe(404);
});

it('devolve a prévia com foto larga, retrato e sem foto; as três são diferentes', async () => {
  vi.stubEnv('VITRINE_COMPONENTES', 'true');
  const imagens = await Promise.all(
    ['?foto=larga', '?foto=retrato', '?foto=outra', `?nome=${'W'.repeat(200)}`].map(async (q) => {
      const r = await pedir(q);
      expect([r.status, r.headers.get('content-type')]).toEqual([200, 'image/jpeg']);
      return Buffer.from(await r.arrayBuffer());
    }),
  );
  expect(await sharp(imagens[0]).metadata()).toMatchObject({ width: 1200, height: 630 });
  expect(new Set(imagens.map((b) => b.toString('base64'))).size).toBe(4);
});
