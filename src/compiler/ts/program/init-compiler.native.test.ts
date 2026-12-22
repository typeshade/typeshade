import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it } from 'bun:test';
import { compile } from '../compile.js';
import { resetCompilerTransport } from './init-compiler.js';
import { isSharedApi, withSharedApi } from './session.js';
import { runningReactor } from './wasm-reactor.js';
import { initCompiler } from '../../../wasm.js';

const WASM_PATH = createRequire(import.meta.url).resolve(
  '@typescript/typescript-wasip1-wasm/lib/tsc.wasm',
);
const HELLO = readFileSync(
  new URL('../../../../examples/gallery/hello/hello.shade.ts', import.meta.url),
  'utf8',
);

afterEach(() => {
  resetCompilerTransport();
});

describe('initCompiler', () => {
  it('resolves at once on Node with the native binary and loads nothing', async () => {
    await initCompiler();
    expect(runningReactor()).toBeUndefined();
  });

  it('closes the native API that a compile() opened before an explicit start', async () => {
    const native = withSharedApi((api) => api);
    await initCompiler(WASM_PATH);
    expect(isSharedApi(native)).toBe(false);
    expect(compile(HELLO).wgsl).toBeDefined();
  });
});
