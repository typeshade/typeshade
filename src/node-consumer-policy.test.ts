import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COMPILER_ENTRIES = ['src/compiler/ts/compile.ts', 'src/core/reflect.ts'];
const NODE_CONSUMER_OPTIONS: ts.CompilerOptions = {
  strict: true,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  target: ts.ScriptTarget.ESNext,
  lib: ['lib.esnext.d.ts'],
  types: ['node'],
  noEmit: true,
  skipLibCheck: true,
};

const program = ts.createProgram(
  COMPILER_ENTRIES.map((f) => path.join(ROOT, f)),
  NODE_CONSUMER_OPTIONS,
);
const reached = program
  .getSourceFiles()
  .map((f) => path.relative(ROOT, f.fileName).split(path.sep).join('/'))
  .filter((f) => f.startsWith('src/'));

describe('a Node consumer of compile() and reflect() (#2199)', () => {
  it('type-checks with no DOM lib and only Node types', () => {
    const messages = ts.getPreEmitDiagnostics(program).map((d) => {
      const where = d.file
        ? `${path.relative(ROOT, d.file.fileName)}(${d.file.getLineAndCharacterOfPosition(d.start ?? 0).line + 1})`
        : '';
      return `${where} TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`;
    });
    expect(messages).toEqual([]);
  }, 120_000);

  it('reaches no file of the WebGL2 or WebGPU runtime', () => {
    expect(reached.length).toBeGreaterThan(COMPILER_ENTRIES.length);
    expect(reached.filter((f) => /^src\/(runtime|rhi)\//.test(f))).toEqual([]);
  });
});
