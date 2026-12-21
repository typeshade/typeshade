// Verifies: Rule 11.11, Rule 11.13 (docs/language-design.md; traced in reqs/).
import { afterAll, describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const TEMP_ROOT = join(import.meta.dirname, '..', '.bun-test');
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

interface Built {
  readonly inputs: readonly string[];
  readonly bytes: number;
}

function bundleOf(lines: readonly string[]): Built {
  mkdirSync(TEMP_ROOT, { recursive: true });
  const dir = mkdtempSync(join(TEMP_ROOT, 'typeshade-no-planner-'));
  dirs.push(dir);
  const entry = join(dir, 'main.ts');
  writeFileSync(entry, lines.join('\n') + '\n');
  const run = spawnSync(
    'bun',
    [
      'build',
      entry,
      '--minify',
      '--target',
      'browser',
      '--outdir',
      join(dir, 'out'),
      `--metafile=${join(dir, 'meta.json')}`,
    ],
    { encoding: 'utf8' },
  );
  expect(run.status, run.stderr).toBe(0);
  const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8')) as {
    inputs: Record<string, unknown>;
  };
  return {
    inputs: Object.keys(meta.inputs).map((p) => p.replaceAll('\\', '/')),
    bytes: statSync(join(dir, 'out', 'main.js')).size,
  };
}

const passFiles = (b: Built): string[] =>
  b.inputs.filter((p) => /(^|\/)src\/core\/passes\//.test(p));
const planFiles = (b: Built): string[] =>
  b.inputs.filter((p) => /(^|\/)src\/core\/fuse-plan\.ts$/.test(p));

const runtime = JSON.stringify(join(import.meta.dirname, 'runtime.ts'));
const fuse = JSON.stringify(join(import.meta.dirname, 'fuse.ts'));
const RUNTIME_ONLY = [`import { createDevice } from ${runtime};`, 'console.log(createDevice);'];
const WITH_FUSE = [...RUNTIME_ONLY, `import ${fuse};`];

describe('a no-splitting browser bundle of typeshade/runtime (change 0196, Rule 11.11)', () => {
  const runtimeOnly = bundleOf(RUNTIME_ONLY);
  const withFuse = bundleOf(WITH_FUSE);

  it('carries no pass but the name table of the atomic fallback, and no fuse planner without typeshade/fuse', () => {
    expect(runtimeOnly.inputs.length).toBeGreaterThan(0);
    expect(passFiles(runtimeOnly)).toEqual(['src/core/passes/atomic-fallback/names.ts']);
    expect(planFiles(runtimeOnly)).toEqual([]);
  });

  it('carries the fuse planner and the passes it reaches once it imports typeshade/fuse', () => {
    expect(planFiles(withFuse)).toHaveLength(1);
    expect(passFiles(withFuse).length).toBeGreaterThan(20);
  });

  it('is smaller without the planner by far more than the planner module itself', () => {
    expect(withFuse.bytes - runtimeOnly.bytes).toBeGreaterThan(100_000);
  });
});
