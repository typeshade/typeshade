import { afterAll, describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../..');
const RESIDENT = join(ROOT, 'src/core/resident.ts');
const scratch: string[] = [];

afterAll(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
});

const toy = (body: string): string =>
  `import { afterEach, it, expect } from 'bun:test';\nimport { configure } from ${JSON.stringify(RESIDENT)};\n${body}\n`;

const leaking = toy(`it('leaks', () => { configure({ prefer: ['cpu'] }); expect(1).toBe(1); });`);
const clean = toy(`it('is clean', () => { expect(1).toBe(1); });`);
const restoring = toy(
  `afterEach(() => configure({}));\nit('restores', () => { configure({ prefer: ['cpu'] }); expect(1).toBe(1); });`,
);
const restoringAfterAll = toy(
  `import { beforeAll, afterAll } from 'bun:test';\nbeforeAll(() => configure({ prefer: ['cpu'] }));\nafterAll(() => configure({}));\nit('holds', () => { expect(1).toBe(1); });`,
);

function runInOneWorker(files: Record<string, string>): { status: number | null; output: string } {
  const dir = mkdtempSync(join(tmpdir(), 'call-layer-defaults-'));
  scratch.push(dir);
  const paths = Object.entries(files).map(([name, source]) => {
    const path = join(dir, name);
    writeFileSync(path, source);
    return path;
  });
  const list = join(dir, 'files.txt');
  writeFileSync(list, `${paths.join('\n')}\n`);
  const result = spawnSync(
    process.execPath,
    ['test', '--parallel=1', '--no-isolate', `--files-from=${list}`],
    { cwd: ROOT, encoding: 'utf8', env: { ...process.env, BUN_OPTIONS: '', NODE_OPTIONS: '' } },
  );
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

describe('the call-layer guard of a worker that keeps its state across files', () => {
  it('fails the file that leaves the tier preference changed, and names it', () => {
    const { status, output } = runInOneWorker({
      'a-leaks.test.ts': leaking,
      'b-clean.test.ts': clean,
    });
    expect(status).not.toBe(0);
    expect(output).toMatch(
      /a-leaks\.test\.ts left the call layer changed: the tier preference is \[cpu\]/,
    );
    expect(output).not.toMatch(/b-clean\.test\.ts left the call layer/);
  });

  it('names the leaking file when it runs second', () => {
    const { status, output } = runInOneWorker({
      'a-clean.test.ts': clean,
      'b-leaks.test.ts': leaking,
    });
    expect(status).not.toBe(0);
    expect(output).toMatch(/b-leaks\.test\.ts left the call layer changed/);
    expect(output).not.toMatch(/a-clean\.test\.ts left the call layer/);
  });

  it('passes files that restore the state in an afterEach', () => {
    const { status, output } = runInOneWorker({ 'a.test.ts': restoring, 'b.test.ts': clean });
    expect(output).not.toMatch(/left the call layer/);
    expect(status).toBe(0);
  });

  it('fails a file that changes the state in beforeAll, as the state outlives the test', () => {
    const { status, output } = runInOneWorker({ 'a-all.test.ts': restoringAfterAll });
    expect(status).not.toBe(0);
    expect(output).toMatch(/a-all\.test\.ts left the call layer changed/);
  });
});
