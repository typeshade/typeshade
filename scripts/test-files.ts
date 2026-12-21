import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const INCLUDE = /^(?:src|scripts|examples)\/.*\.test\.ts$/;

export function testFiles(root = ROOT): string[] {
  return execFileSync(
    'git',
    ['-C', root, 'ls-files', '--cached', '--others', '--exclude-standard'],
    { encoding: 'utf8' },
  )
    .split('\n')
    .filter((f) => INCLUDE.test(f) && existsSync(join(root, f)))
    .sort();
}
