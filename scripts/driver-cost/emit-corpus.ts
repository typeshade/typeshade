import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import type { Corpus } from './types.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));

export async function emitCorpus(
  root: string,
  scratch: string,
  name: string,
  passes = false,
): Promise<Corpus> {
  const out = join(scratch, `${name}.json`);
  const register = pathToFileURL(join(HERE, '../node/register.mjs')).href;
  await promisify(execFile)(
    process.execPath,
    ['--import', register, join(HERE, 'corpus.ts'), resolve(root), out, passes ? 'passes' : ''],
    { maxBuffer: 1 << 26 },
  );
  return JSON.parse(readFileSync(out, 'utf8')) as Corpus;
}
