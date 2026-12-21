import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path, { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { failuresOf } from './consumer-gate/compare.js';
import {
  CLASS_CONFIG,
  ENTRY_CLASS,
  SKIPPED_EXPORTS,
  classOf,
  readEntries,
} from './consumer-gate/entries.js';
import { SETTINGS, fileKey, type Setting } from './consumer-gate/run.js';
import { errorsOf } from './consumer-gate/tsc-cli.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TSC = join(ROOT, 'node_modules/typescript/bin/tsc');

function plantedErrors(setting: Setting, source: string): number {
  const dir = mkdtempSync(join(tmpdir(), 'consumer-gate-'));
  try {
    writeFileSync(join(dir, 'planted.ts'), source);
    const counts = errorsOf(dir, TSC, 'plain', setting, ['planted.ts'], ROOT);
    return Object.values(counts).reduce((sum, n) => sum + n, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('consumer gate entries', () => {
  const packageExports = Object.keys(
    (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { exports: object }).exports,
  );

  it('reads every export of package.json that is a source, and skips the generated declaration', () => {
    const names = readEntries(ROOT).map((entry) => entry.name);
    expect(names).toEqual(packageExports.filter((name) => !SKIPPED_EXPORTS.includes(name)));
    expect(names.length).toBeGreaterThanOrEqual(16);
    expect(names).not.toContain('./shade');
  });

  it('reads the default condition and ignores the typeshade condition', () => {
    const files = Object.fromEntries(readEntries(ROOT).map((entry) => [entry.name, entry.file]));
    expect(files['./algorithms']).toBe('src/algorithms/index.ts');
    expect(files['./random']).toBe('src/random/index.ts');
  });

  it('gives each export a row, and each row an export', () => {
    for (const entry of readEntries(ROOT)) expect(() => classOf(entry)).not.toThrow();
    for (const name of Object.keys(ENTRY_CLASS)) expect(packageExports).toContain(name);
  });

  it('fails on an export that has no row', () => {
    expect(() => classOf({ name: './unlisted', file: 'src/unlisted.ts' })).toThrow(/no row/);
  });

  it('names a tsconfig that exists for each class', () => {
    for (const config of Object.values(CLASS_CONFIG)) {
      expect(() => readFileSync(join(ROOT, config), 'utf8')).not.toThrow();
    }
  });
});

describe('consumer gate instrument', () => {
  it('sees an optional member that is assigned undefined under exactOptionalPropertyTypes', () => {
    const planted = 'interface A { x?: string }\nexport const a: A = { x: undefined };\n';
    expect(plantedErrors('exactOptionalPropertyTypes', planted)).toBeGreaterThan(0);
    expect(plantedErrors('strict', planted)).toBe(0);
  });

  it('sees an unchecked index under noUncheckedIndexedAccess', () => {
    const planted = 'export const f = (xs: number[]): number => xs[0];\n';
    expect(plantedErrors('noUncheckedIndexedAccess', planted)).toBeGreaterThan(0);
    expect(plantedErrors('strict', planted)).toBe(0);
  });

  it('sees a dotted read of an index signature under noPropertyAccessFromIndexSignature', () => {
    const planted = 'export const f = (r: Record<string, number>) => r.k;\n';
    expect(plantedErrors('noPropertyAccessFromIndexSignature', planted)).toBeGreaterThan(0);
    expect(plantedErrors('strict', planted)).toBe(0);
  });

  it('sees a DOM name where the lib is ESNext and types is empty', () => {
    expect(plantedErrors('strict', 'export const c = (): unknown => console;\n')).toBeGreaterThan(
      0,
    );
  });

  it('counts errors by file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'consumer-gate-'));
    try {
      writeFileSync(
        join(dir, 'a.ts'),
        'export const a: number = "x";\nexport const b: number = "y";\n',
      );
      expect(errorsOf(dir, TSC, 'plain', 'strict', ['a.ts'], ROOT)).toEqual({ 'a.ts': 2 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('consumer gate failures', () => {
  const empty = {
    strict: {},
    noUncheckedIndexedAccess: {},
    exactOptionalPropertyTypes: {},
    noPropertyAccessFromIndexSignature: {},
  };

  it('passes when no file has an error', () => {
    expect(failuresOf(empty)).toEqual([]);
  });

  it.each(SETTINGS)('fails on a file with an error under %s', (setting) => {
    const failures = failuresOf({ ...empty, [setting]: { 'src/a.ts': 1 } });
    expect(failures).toEqual([`src/a.ts: errors under ${setting}`]);
  });

  it('names each file once for each setting', () => {
    expect(
      failuresOf({
        ...empty,
        strict: { 'src/c.ts': 1 },
        exactOptionalPropertyTypes: { 'src/a.ts': 2, 'src/b.ts': 1 },
      }),
    ).toHaveLength(3);
  });

  it('has no baseline file', () => {
    expect(existsSync(join(ROOT, 'scripts/consumer-gate-baseline.json'))).toBe(false);
  });
});

describe('consumer gate file keys', () => {
  it('gives a / separated key for a Windows path', () => {
    expect(fileKey('C:\\repo', 'C:\\repo\\src\\core\\ir.ts', path.win32)).toBe('src/core/ir.ts');
  });

  it('gives the same key for a POSIX path', () => {
    expect(fileKey('/repo', '/repo/src/core/ir.ts', path.posix)).toBe('src/core/ir.ts');
  });
});
