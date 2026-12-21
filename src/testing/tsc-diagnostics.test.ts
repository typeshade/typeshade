import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ModuleKind, ModuleResolutionKind } from 'typescript/sync';
import { afterAll, describe, expect, it } from 'bun:test';
import { tscDiagnostics } from './tsc-diagnostics.js';

const dir = mkdtempSync(join(tmpdir(), 'typeshade-tsc-diagnostics-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const OPTIONS = {
  module: ModuleKind.ESNext,
  moduleResolution: ModuleResolutionKind.Bundler,
  noEmit: true,
  strict: true,
  lib: ['lib.es2022.d.ts'],
  types: [],
};

describe('tscDiagnostics', () => {
  it('reports no diagnostic for a program that type-checks', () => {
    const file = join(dir, 'right.ts');
    writeFileSync(file, 'export const n: number = 1;\n');
    expect(tscDiagnostics([file], OPTIONS)).toEqual([]);
  });

  it('reports the code, the file, the line and the message of a seeded error', () => {
    const file = join(dir, 'wrong.ts');
    writeFileSync(file, 'export const ok: number = 1;\nexport const n: string = 1;\n');
    expect(tscDiagnostics([file], OPTIONS)).toEqual([
      {
        code: 2322,
        fileName: file,
        line: 2,
        message: "Type 'number' is not assignable to type 'string'.",
      },
    ]);
  });

  it('reports a syntax error', () => {
    const file = join(dir, 'syntax.ts');
    writeFileSync(file, 'export const = ;\n');
    expect(tscDiagnostics([file], OPTIONS).map((d) => d.line)).toContain(1);
  });
});
