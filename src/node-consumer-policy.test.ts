import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind, ModuleResolutionKind } from 'typescript/sync';
import type { CompilerOptions } from 'typescript/sync';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COMPILER_ENTRY = 'src/compiler.ts';
const NODE_CONSUMER_OPTIONS: CompilerOptions = {
  strict: true,
  module: ModuleKind.ESNext,
  moduleResolution: ModuleResolutionKind.Bundler,
  target: ScriptTarget.ESNext,
  lib: ['lib.esnext.d.ts'],
  types: ['node'],
  noEmit: true,
  skipLibCheck: true,
};

const program = ts.createProgram([path.join(ROOT, COMPILER_ENTRY)], NODE_CONSUMER_OPTIONS);
const reached = program
  .getSourceFiles()
  .map((f) => path.relative(ROOT, f.fileName).split(path.sep).join('/'))
  .filter((f) => f.startsWith('src/'));

describe('the compiler entry for a Node consumer (#2199, change 0179)', () => {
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
    expect(reached.length).toBeGreaterThan(1);
    expect(reached.filter((f) => /^src\/(runtime|rhi|language-service)(\/|\.ts$)/.test(f))).toEqual(
      [],
    );
  });

  it('maps ./compiler to the file src/compiler.ts, not the directory src/compiler/', () => {
    const manifest = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      exports: Record<string, unknown>;
    };
    expect(manifest.exports['./compiler']).toBe('./src/compiler.ts');
    expect(existsSync(path.join(ROOT, COMPILER_ENTRY))).toBe(true);
  });
});
