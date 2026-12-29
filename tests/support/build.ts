import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const RAIZ = resolve(import.meta.dirname, '../..');
const NEXT = resolve(RAIZ, 'node_modules/next/dist/bin/next');
const TRAVA = resolve(tmpdir(), `agenda-beleza-build-${createHash('sha256').update(RAIZ).digest('hex').slice(0, 16)}.pid`);

const codigo = (e: unknown) => (e as NodeJS.ErrnoException).code;

function tomarTrava(): boolean {
  try {
    writeFileSync(TRAVA, String(process.pid), { flag: 'wx' });
    return true;
  } catch (e) {
    if (codigo(e) !== 'EEXIST') throw e;
    return false;
  }
}

/** Trava de uma execução interrompida: o processo que a criou não existe mais. */
function soltarSeAbandonada(): void {
  try {
    const pid = Number(readFileSync(TRAVA, 'utf8'));
    if (pid > 0) process.kill(pid, 0);
  } catch (e) {
    if (codigo(e) === 'ESRCH') rmSync(TRAVA, { force: true });
    else if (codigo(e) !== 'ENOENT' && codigo(e) !== 'EPERM') throw e;
  }
}

/**
 * Compila o app se ainda não houver `.next`. Os arquivos de teste rodam em workers paralelos e o Next recusa
 * dois `next build` simultâneos na mesma pasta, então só um compila e os demais esperam o fim. A existência do
 * `BUILD_ID` só é conferida com a trava na mão, porque ele aparece antes de a compilação terminar.
 */
export async function garantirBuild(env: NodeJS.ProcessEnv): Promise<void> {
  while (!tomarTrava()) {
    soltarSeAbandonada();
    await new Promise((r) => setTimeout(r, 250));
  }
  try {
    if (!existsSync(resolve(RAIZ, '.next/BUILD_ID'))) {
      execFileSync(process.execPath, [NEXT, 'build'], { cwd: RAIZ, env, stdio: ['ignore', 'ignore', 'inherit'] });
    }
  } finally {
    rmSync(TRAVA, { force: true });
  }
}
