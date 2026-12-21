import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../testing/both-halves.js';
import { browserLikeHost } from '../../testing/browser-like-host.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { initCompiler } from '../../wasm.js';
import { compile } from './compile.js';
import { replaceCompilerHost, type WasmOnDisk } from './program/compiler-host.js';
import { resetCompilerTransport } from './program/init-compiler.js';
import { findUseTypeshadeDirective, hasUseTypeshadeDirective } from './directive.js';
import { compileTsSource, isTypeshadeSource } from './source-file.js';

const WASM_PATH = createRequire(import.meta.url).resolve(
  '@typescript/typescript-wasip1-wasm/lib/tsc.wasm',
);
const SHADER = `"use typeshade";
export function fs(): vec4 { return vec4(1, 0, 0, 1); }
`;
const NOT_INITIALIZED =
  "The compiler is not initialized in this host. Call 'await initCompiler()' from 'typeshade/wasm' once before compile().";

let restore: () => void = () => undefined;

beforeEach(() => {
  resetCompilerTransport();
  restore = replaceCompilerHost(browserLikeHost());
});

afterEach(() => {
  restore();
  resetCompilerTransport();
});

describe('compile() before initCompiler() in a host with no native binary (TS8081)', () => {
  it('is refused in both halves with one sentence that names the init', () => {
    bothRefuse(SHADER, 'TS8081', NOT_INITIALIZED);
  });

  it('gives an empty result whose eval names the refusal', () => {
    const result = compile(SHADER, { fileName: 'red.shade.ts' });
    expect(result.diagnostics).toEqual([
      {
        message: NOT_INITIALIZED,
        fileName: 'red.shade.ts',
        line: 1,
        character: 1,
        endLine: 1,
        endCharacter: 1,
        category: 'error',
        code: 'TS8081',
        start: 0,
        length: 0,
      },
    ]);
    expect(result.wgsl).toBeUndefined();
    expect(result.module.funcs).toEqual([]);
    expect(compile(SHADER).module).not.toBe(result.module);
    expect(() => result.eval('fs')).toThrow(
      `Cannot evaluate "fs": the module did not compile. red.shade.ts:1:1 TS8081 ${NOT_INITIALIZED}`,
    );
  });

  it('is refused by compileTsSource with the same diagnostic', () => {
    const result = compileTsSource(SHADER);
    expect(result.diagnostics.map((d) => `${d.code} ${d.fileName} ${d.message}`)).toEqual([
      `TS8081 typeshade-input.ts ${NOT_INITIALIZED}`,
    ]);
    expect(result.hasDirective).toBe(false);
  });

  it('makes the directive reads, which return no diagnostics, throw the same sentence', () => {
    for (const read of [
      () => isTypeshadeSource(SHADER),
      () => hasUseTypeshadeDirective(SHADER, 'a.shade.ts'),
      () => findUseTypeshadeDirective(SHADER, 'a.shade.ts'),
    ]) {
      expect(read).toThrow(NOT_INITIALIZED);
      expect(() => read()).toThrow(expect.objectContaining({ code: 'TS8081' }));
    }
  });

  it('gives no answer from the other requests of the language service', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('a.shade.ts', SHADER);
    const at = { line: 1, character: 30 };
    expect(service.getCompletions('a.shade.ts', at)).toEqual([]);
    expect(service.getHover('a.shade.ts', at)).toBeUndefined();
    expect(service.getDefinition('a.shade.ts', at)).toEqual([]);
    expect(service.getReferences('a.shade.ts', at)).toEqual([]);
    expect(service.getDocumentSymbols('a.shade.ts')).toEqual([]);
    expect(service.getSemanticTokens('a.shade.ts')).toEqual([]);
    expect(service.getSignatureHelp('a.shade.ts', at)).toBeUndefined();
    expect(service.getCompiledOutput('a.shade.ts', 'wgsl')).toBeUndefined();
  });

  it('compiles in both halves after initCompiler()', async () => {
    await initCompiler(WASM_PATH);
    expect(compile(SHADER).wgsl).toBeDefined();
    const service = createTypeshadeLanguageService();
    service.openDocument('a.shade.ts', SHADER);
    expect(service.getDiagnostics('a.shade.ts')).toEqual([]);
  });
});

describe('compile() on a host with no native binary whose wasm build cannot start (TS8081)', () => {
  const onDisk = (found: WasmOnDisk) => {
    const browser = browserLikeHost();
    return { ...browser, cwd: '/', wasmOnDisk: () => found };
  };
  const NO_BUILD =
    'This host has no native TypeScript binary, and the TypeScript wasm build could not start.';

  it.each([
    [
      'a missing package',
      {
        missing: new Error(
          '@typescript/typescript-wasip1-wasm is not installed. Install it at the version of typescript.',
        ),
      },
      `${NO_BUILD} @typescript/typescript-wasip1-wasm is not installed. Install it at the version of typescript.`,
    ],
    [
      'a package of another version',
      { bytes: new Uint8Array(), version: '7.1.1', typescriptVersion: '7.1.2' },
      `${NO_BUILD} The TypeScript wasm build is 7.1.1, and typescript is 7.1.2. Install @typescript/typescript-wasip1-wasm@7.1.2.`,
    ],
  ])('names %s in both halves', (_what, found, sentence) => {
    restore();
    restore = replaceCompilerHost(onDisk(found));
    bothRefuse(SHADER, 'TS8081', sentence);
  });

  it('reports a corrupt tsc.wasm instead of throwing', () => {
    restore();
    restore = replaceCompilerHost(
      onDisk({ bytes: new Uint8Array([1, 2, 3]), version: '7.1.2', typescriptVersion: '7.1.2' }),
    );
    const [diagnostic] = compile(SHADER).diagnostics;
    expect(diagnostic?.code).toBe('TS8081');
    expect(diagnostic?.message.startsWith(`${NO_BUILD} WebAssembly.Module(): `)).toBe(true);
  });
});
