import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind, ModuleResolutionKind } from 'typescript/sync';
import type { RawCompilerOptions } from 'typescript/sync';
import { afterAll, describe, expect, it } from 'bun:test';
import { openProject } from './compiler/ts/program/open-project.js';
import { diagnosticLines, preEmitDiagnostics } from './testing/diagnostic-lines.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COMPILER_ENTRY = 'src/compiler.ts';
const NODE_CONSUMER_OPTIONS: RawCompilerOptions = {
  strict: true,
  module: ModuleKind.ESNext,
  moduleResolution: ModuleResolutionKind.Bundler,
  target: ScriptTarget.ESNext,
  lib: ['lib.esnext.d.ts'],
  types: ['node'],
  noEmit: true,
  skipLibCheck: true,
};

const reader = openProject({
  files: [],
  rootFiles: [path.join(ROOT, COMPILER_ENTRY)],
  compilerOptions: NODE_CONSUMER_OPTIONS,
  disk: 'read',
});
afterAll(() => reader.close());
const reached = reader
  .use(({ program }) => program.getSourceFileNames())
  .map((f) => path.relative(ROOT, f).split(path.sep).join('/'))
  .filter((f) => f.startsWith('src/'));

describe('the compiler entry for a Node consumer (#2199, change 0179)', () => {
  it('type-checks with no DOM lib and only Node types', () => {
    const messages = reader.use((project) => diagnosticLines(preEmitDiagnostics(project), ROOT));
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
