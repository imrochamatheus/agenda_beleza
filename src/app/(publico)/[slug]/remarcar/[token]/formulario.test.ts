import { expect, it } from 'vitest';

import { lerFormulario } from './formulario';

it('lê os campos de texto; repetido vira lista, arquivo é ignorado', () => {
  const fd = new FormData();
  fd.set('slug', 'salao');
  fd.append('token', 'a');
  fd.append('token', 'b');
  fd.set('h0', 'x');
  fd.set('i0', new Blob(['x']));
  expect(lerFormulario(fd)).toEqual({ slug: 'salao', token: '', params: { slug: 'salao', token: ['a', 'b'], h0: 'x', i0: [] } });
});
