import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path, { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { baselineOf, failuresOf } from './consumer-gate/compare.js';
import {
  CLASS_CONFIG,
  ENTRY_CLASS,
  SKIPPED_EXPORTS,
  classOf,
  readEntries,
} from './consumer-gate/entries.js';
import {
  RATCHETED_OPTIONS,
  countByFile,
  diagnosticsOf,
  fileKey,
  optionsFor,
} from './consumer-gate/run.js';
import { readConsumerBaseline } from './consumer-gate.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function plantedErrors(
  setting: 'strict' | (typeof RATCHETED_OPTIONS)[number],
  source: string,
): number {
  const dir = mkdtempSync(join(tmpdir(), 'consumer-gate-'));
  try {
    writeFileSync(join(dir, 'planted.ts'), source);
    const all = diagnosticsOf(dir, ['planted.ts'], optionsFor(ROOT, 'plain', setting));
    return all.length;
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

  it('groups diagnostics by file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'consumer-gate-'));
    try {
      writeFileSync(
        join(dir, 'a.ts'),
        'export const a: number = "x";\nexport const b: number = "y";\n',
      );
      const all = diagnosticsOf(dir, ['a.ts'], optionsFor(ROOT, 'plain', 'strict'));
      expect(countByFile(dir, all)).toEqual({ 'a.ts': 2 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('consumer gate ratchet', () => {
  const empty = {
    strict: {},
    noUncheckedIndexedAccess: {},
    exactOptionalPropertyTypes: {},
    noPropertyAccessFromIndexSignature: {},
  };
  const listed = {
    noUncheckedIndexedAccess: ['src/a.ts'],
    exactOptionalPropertyTypes: [],
    noPropertyAccessFromIndexSignature: [],
  };

  it('passes when the failing files equal the baseline', () => {
    expect(failuresOf({ ...empty, noUncheckedIndexedAccess: { 'src/a.ts': 2 } }, listed)).toEqual(
      [],
    );
  });

  it('fails on a file that is not in the baseline', () => {
    const failures = failuresOf(
      { ...empty, noUncheckedIndexedAccess: { 'src/a.ts': 1, 'src/b.ts': 1 } },
      listed,
    );
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain('src/b.ts');
  });

  it('fails on a file in the baseline that has no error, so the list must shrink', () => {
    const failures = failuresOf(empty, listed);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain('remove it from the baseline');
  });

  it('skips the stale check on a TypeScript that is not the pinned one', () => {
    expect(failuresOf(empty, listed, false)).toEqual([]);
  });

  it('fails on any error under strict, verbatimModuleSyntax and isolatedModules', () => {
    expect(
      failuresOf(
        { ...empty, strict: { 'src/c.ts': 1 }, noUncheckedIndexedAccess: { 'src/a.ts': 1 } },
        listed,
      ),
    ).toHaveLength(1);
  });

  it('bakes sorted file lists', () => {
    const baseline = baselineOf({
      ...empty,
      exactOptionalPropertyTypes: { 'src/z.ts': 1, 'src/a.ts': 3 },
    });
    expect(baseline.exactOptionalPropertyTypes).toEqual(['src/a.ts', 'src/z.ts']);
  });

  it('keeps the recorded baseline sorted, with a list for each option, and no file twice', () => {
    const baseline = readConsumerBaseline(ROOT);
    for (const option of RATCHETED_OPTIONS) {
      const files = baseline[option];
      expect(files).toEqual([...new Set(files)].sort());
    }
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
