import { afterAll, describe, expect, it } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { TEST_TREES, testFiles } from './test-inventory.js';

const roots: string[] = [];
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function fixture(files: string[]): string {
  const root = mkdtempSync(join(tmpdir(), 'typeshade test inventory '));
  roots.push(root);
  const env = { ...process.env };
  for (const key of ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE']) delete env[key];
  execFileSync('git', ['init', '--quiet'], { cwd: root, env, stdio: 'ignore' });
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), 'export {};\n');
  }
  return root;
}

describe('testFiles', () => {
  it('lists the *.test.ts files of the test trees, sorted, relative to the root', () => {
    const root = fixture([
      'src/b.test.ts',
      'scripts/a.test.ts',
      'examples/x/c.test.ts',
      'src/a.test.ts',
      'src/helper.ts',
      'docs/d.test.ts',
      'journeys/e.test.ts',
      'src/node_modules/f.test.ts',
    ]);
    expect(testFiles(root)).toEqual([
      'examples/x/c.test.ts',
      'scripts/a.test.ts',
      'src/a.test.ts',
      'src/b.test.ts',
    ]);
  });

  it('names the same trees that the move-purity checker runs', () => {
    expect([...TEST_TREES]).toEqual(['src', 'scripts', 'examples', 'packages']);
  });
});
