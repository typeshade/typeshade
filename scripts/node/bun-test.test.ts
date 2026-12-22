import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'bun:test';
import { NODE_FLAGS } from '../run-tests.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'bun-test-shim-'));

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

function underNode(name: string, body: string): { status: number | null; output: string } {
  const file = join(scratch, `${name}.test.ts`);
  writeFileSync(file, `import { describe, expect, it } from 'bun:test';\n${body}`);
  const run = spawnSync('node', [...NODE_FLAGS, '--test', '--test-reporter=tap', file], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  return { status: run.status, output: `${run.stdout}${run.stderr}` };
}

describe('the bun:test shim of the Node leg', () => {
  it('passes a test that asserts what holds', () => {
    const run = underNode('holds', "it('adds', () => { expect(1 + 1).toBe(2); });\n");
    expect(run.output).toContain('# pass 1');
    expect(run.status).toBe(0);
  });

  it('fails a test that asserts what does not hold', () => {
    const run = underNode('fails', "it('adds', () => { expect(1 + 1).toBe(3); });\n");
    expect(run.output).toContain('# fail 1');
    expect(run.status).not.toBe(0);
  });

  it('fails expect.assertions(n), which it cannot count', () => {
    const run = underNode('assertions', "it('counts', () => { expect.assertions(1); });\n");
    expect(run.output).toContain('expect.assertions() is not counted under node --test');
    expect(run.status).not.toBe(0);
  });

  it('fails expect.hasAssertions(), which it cannot count', () => {
    const run = underNode('has-assertions', "it('counts', () => { expect.hasAssertions(); });\n");
    expect(run.output).toContain('expect.hasAssertions() is not counted under node --test');
    expect(run.status).not.toBe(0);
  });

  it('fails a test that takes a done callback', () => {
    const run = underNode(
      'done',
      "describe('d', () => { it('waits', (done: () => void) => { setTimeout(done, 10); }); });\n",
    );
    expect(run.output).toContain('takes a parameter (a done callback)');
    expect(run.status).not.toBe(0);
  });

  it('names each row of it.each and passes the row to the test', () => {
    const run = underNode(
      'each',
      "it.each([[1, 2], [2, 4]])('doubles %s to %s', (a: number, b: number) => { expect(a * 2).toBe(b); });\n",
    );
    expect(run.output).toContain('doubles 1 to 2');
    expect(run.output).toContain('doubles 2 to 4');
    expect(run.status).toBe(0);
  });

  it('fails a describe whose body throws, beside a test that passes', () => {
    const run = underNode(
      'describe-throws',
      "it('adds', () => { expect(1).toBe(1); });\ndescribe('d', () => { throw new Error('the body broke'); });\n",
    );
    expect(run.output).toContain('the body broke');
    expect(run.output).toContain('# fail 1');
    expect(run.status).not.toBe(0);
  });

  it('fails a file that throws when it loads', () => {
    const run = underNode('load-throws', "throw new Error('the file broke');\n");
    expect(run.output).toContain('the file broke');
    expect(run.status).not.toBe(0);
  });
});
