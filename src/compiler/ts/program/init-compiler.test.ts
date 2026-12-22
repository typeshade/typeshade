import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it } from 'bun:test';
import { browserLikeHost } from '../../../testing/browser-like-host.js';
import { compile } from '../compile.js';
import { compilerHost, replaceCompilerHost } from './compiler-host.js';
import {
  resetCompilerTransport,
  startCompiler,
  transportLeftChanged,
  type PackagedWasm,
} from './init-compiler.js';
import { isSharedApi, withSharedApi } from './session.js';
import { runningReactor, startReactorFromDisk } from './wasm-reactor.js';
import { initCompiler } from '../../../wasm.js';

const WASM_PATH = createRequire(import.meta.url).resolve(
  '@typescript/typescript-wasip1-wasm/lib/tsc.wasm',
);
const GALLERY = ['hello', 'id-pick', 'array-length', 'bit-bump', 'bitfield-bands'].map((name) =>
  readFileSync(
    new URL(`../../../../examples/gallery/${name}/${name}.shade.ts`, import.meta.url),
    'utf8',
  ),
);

const packagedAt = (version: string) => async (): Promise<PackagedWasm> => ({
  wasmURL: new URL(`file://${WASM_PATH}`),
  version,
  typescriptVersion: '7.1.2',
});

const outputOf = (source: string): unknown => {
  const result = compile(source, { fileName: 'g.shade.ts' });
  return { wgsl: result.wgsl, glsl: result.glsl, diagnostics: result.diagnostics };
};

afterEach(() => {
  resetCompilerTransport();
});

describe('initCompiler', () => {
  it('resolves at once on Node with the native binary and loads nothing', async () => {
    await initCompiler();
    expect(runningReactor()).toBeUndefined();
  });

  it('shares one promise between calls that overlap, and resolves at once after the start', async () => {
    const first = initCompiler(WASM_PATH);
    const second = initCompiler(WASM_PATH);
    expect(second).toBe(first);
    await first;
    expect(runningReactor()).toBeDefined();
    const started = performance.now();
    await initCompiler(WASM_PATH);
    expect(performance.now() - started).toBeLessThan(50);
  });

  it('returns the promise of a running start to a call with another source, and ignores it', async () => {
    const first = initCompiler(WASM_PATH);
    const second = initCompiler('/no/such/tsc.wasm');
    expect(second).toBe(first);
    await second;
    expect(runningReactor()).toBeDefined();
    await initCompiler('/no/such/tsc.wasm');
    expect(runningReactor()).toBeDefined();
  });

  it('moves a native host to the wasm build on a call with a source after a call with none', async () => {
    const restore = replaceCompilerHost({ ...compilerHost(), nativeTransportResolves: () => true });
    try {
      await initCompiler();
      expect(runningReactor()).toBeUndefined();
      await initCompiler(WASM_PATH);
      expect(runningReactor()).toBeDefined();
    } finally {
      restore();
    }
    expect(compile(GALLERY[0]!, { fileName: 'g.shade.ts' }).diagnostics).toEqual([]);
  });

  it('compiles the gallery through the wasm build as the native build does', async () => {
    const native = GALLERY.map(outputOf);
    await initCompiler(WASM_PATH);
    expect(GALLERY.map(outputOf)).toEqual(native);
  });

  it('closes the native API that a compile() opened before an explicit start', async () => {
    const native = withSharedApi((api) => api);
    await initCompiler(WASM_PATH);
    expect(isSharedApi(native)).toBe(false);
    expect(compile(GALLERY[0]!).wgsl).toBeDefined();
  });

  it('refuses a path with no file, and a later call with a good path starts', async () => {
    await expect(initCompiler('/no/such/tsc.wasm')).rejects.toThrow(
      "initCompiler could not load the TypeScript wasm build from /no/such/tsc.wasm: ENOENT: no such file or directory, open '/no/such/tsc.wasm'",
    );
    expect(runningReactor()).toBeUndefined();
    await initCompiler(WASM_PATH);
    expect(runningReactor()).toBeDefined();
  });

  it('refuses a server answer that is not ok', async () => {
    const answer = new Response('missing', { status: 404, statusText: 'Not Found' });
    await expect(initCompiler(answer)).rejects.toThrow(
      'initCompiler could not load the TypeScript wasm build from a Response: the server answered 404 Not Found for a Response',
    );
  });

  it('refuses an HTML page served in place of tsc.wasm, and names the Vite setting', async () => {
    const page = new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } });
    await expect(initCompiler(page)).rejects.toThrow(
      "initCompiler could not load the TypeScript wasm build from a Response: the server sent an HTML page in place of tsc.wasm. Under 'vite dev', exclude '@typescript/typescript-wasip1-wasm' from optimizeDeps: the typeshade/vite plugin does this.",
    );
  });

  it('compiles a wasm body that a server sends with another MIME type', async () => {
    const body = new Response(readFileSync(WASM_PATH), {
      headers: { 'content-type': 'application/octet-stream' },
    });
    await initCompiler(body);
    expect(runningReactor()).toBeDefined();
  });

  it('refuses a module that is not the TypeScript reactor', async () => {
    const empty = new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
    await expect(initCompiler(empty)).rejects.toThrow(
      /^initCompiler could not start the TypeScript wasm build from a WebAssembly\.Module: /,
    );
    expect(runningReactor()).toBeUndefined();
  });

  it('refuses a wasm package of another version than typescript', async () => {
    const restore = replaceCompilerHost(browserLikeHost());
    try {
      await expect(startCompiler(undefined, packagedAt('7.1.1'))).rejects.toThrow(
        'initCompiler could not load the TypeScript wasm build from @typescript/typescript-wasip1-wasm: The TypeScript wasm build is 7.1.1, and typescript is 7.1.2. Install @typescript/typescript-wasip1-wasm@7.1.2.',
      );
      await startCompiler(undefined, packagedAt('7.1.2'));
      expect(runningReactor()).toBeDefined();
    } finally {
      restore();
    }
  });

  it("names 'wasm-unsafe-eval' when a Content Security Policy refuses the build", async () => {
    const restore = replaceCompilerHost(browserLikeHost());
    try {
      const refused = async (): Promise<PackagedWasm> => {
        throw new Error(
          "WebAssembly.compileStreaming(): Refused to compile or instantiate WebAssembly module because 'unsafe-eval' is not an allowed source of script in the following Content Security Policy directive: \"script-src 'self'\".",
        );
      };
      await expect(startCompiler(undefined, refused)).rejects.toThrow(
        "initCompiler could not compile the TypeScript wasm build from @typescript/typescript-wasip1-wasm: the Content Security Policy of the page refuses WebAssembly. Add 'wasm-unsafe-eval' to script-src.",
      );
    } finally {
      restore();
    }
  });
});

describe('the guard that each test file leaves the compiler transport as it found it', () => {
  it('names a running reactor, a pending start and a replaced host, and nothing after a reset', async () => {
    resetCompilerTransport();
    expect(transportLeftChanged()).toEqual([]);
    const started = initCompiler(WASM_PATH);
    expect(transportLeftChanged()).toEqual(['a start is pending']);
    await started;
    expect(transportLeftChanged()).toEqual(['a wasm reactor runs']);
    const restore = replaceCompilerHost(browserLikeHost());
    expect(transportLeftChanged()).toEqual([
      'a wasm reactor runs',
      'the compiler host is replaced',
    ]);
    restore();
    resetCompilerTransport();
    expect(transportLeftChanged()).toEqual([]);
  });

  it('names no reactor that the host started from disk because no native transport resolves', () => {
    resetCompilerTransport();
    startReactorFromDisk();
    expect(transportLeftChanged()).toEqual(
      compilerHost().nativeTransportResolves() ? ['a wasm reactor runs'] : [],
    );
    resetCompilerTransport();
  });
});
