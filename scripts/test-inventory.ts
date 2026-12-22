// The one list of test files that `bun test` runs (`scripts/run-tests.ts`) and that the
// selection scripts read (`affected-tests.ts`, `static-related.ts`, `doc-tests.ts`,
// `typescript-tests.ts`): the tracked and the untracked, not ignored, `*.test.ts` files outside `node_modules/` of
// `TEST_TREES`, as paths relative to the root, sorted.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TEST_TREES = ['src', 'scripts', 'examples', 'packages'] as const;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const INCLUDE = new RegExp(`^(?:${TEST_TREES.join('|')})/.*\\.test\\.ts$`);

export function testFiles(root = ROOT): string[] {
  return execFileSync(
    'git',
    ['-C', root, 'ls-files', '--cached', '--others', '--exclude-standard'],
    { encoding: 'utf8' },
  )
    .split('\n')
    .filter((f) => INCLUDE.test(f) && !f.includes('node_modules/') && existsSync(join(root, f)))
    .sort();
}
