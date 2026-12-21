import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { compileTsSource, type CompileTsSourceOptions } from './source-file.js';

const D = '"use typeshade";\n';
const MAIN = '/p/main.shade.ts';
const files: Record<string, string> = {
  [MAIN]: `${D}import { used } from "./used.shade.ts";\nexport function f(): f32 { return used(); }\n`,
  '/p/used.shade.ts': `${D}export function used(): f32 { return 1.; }\n`,
};
const OPTIONS_READ_AS_ABSENT: CompileTsSourceOptions = {
  fileName: undefined,
  requireDirective: undefined,
  emit: undefined,
  sourceFile: undefined,
  deprecations: undefined,
  checkReservedNames: undefined,
  readDocument: undefined,
  resolveImport: undefined,
};

const outcome = (r: ReturnType<typeof compileTsSource>): unknown => ({
  wgsl: r.wgsl,
  diagnostics: r.diagnostics.map((d) => `${d.fileName} ${d.code} ${d.message}`),
  funcs: r.funcs.map((f) => f.name),
});

describe('a compile option that is present with the value undefined reads as absent', () => {
  it('a single source compiles as it does with no options', () => {
    const source = `${D}export function f(): f32 { return 1.; }\n`;
    expect(outcome(compileTsSource(source, OPTIONS_READ_AS_ABSENT))).toEqual(
      outcome(compileTsSource(source)),
    );
  });

  it('a program with an import merges the options of the entry and of each file without losing a reader', () => {
    const read = (f: string): string | undefined => files[f];
    const written = { fileName: MAIN, readDocument: read } as const;
    const withUndefined = { ...OPTIONS_READ_AS_ABSENT, ...written };
    expect(outcome(compileTsSource(files[MAIN]!, withUndefined))).toEqual(
      outcome(compileTsSource(files[MAIN]!, written)),
    );
    expect(compileTsSource(files[MAIN]!, withUndefined).wgsl).toContain('fn used()');
  });

  it('compile passes an undefined fileName as no fileName', () => {
    const source = `${D}export function f(): f32 { return 1.; }\n`;
    const absent = compile(source);
    const present = compile(source, { fileName: undefined });
    expect(present.wgsl).toBe(absent.wgsl);
    expect(present.diagnostics).toEqual(absent.diagnostics);
  });
});
