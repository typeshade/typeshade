import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { instantiateWasm } from 'typescript/wasm';
import { afterEach, describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../testing/both-halves.js';
import { initCompiler } from '../../../wasm.js';
import { compile } from '../compile.js';
import { browserLikeHost } from '../../../testing/browser-like-host.js';
import { replaceCompilerHost } from './compiler-host.js';
import { resetCompilerTransport } from './init-compiler.js';
import {
  reactorRestart,
  runningReactor,
  stoppedReactorModule,
  useReactor,
} from './wasm-reactor.js';

const WASM_PATH = createRequire(import.meta.url).resolve(
  '@typescript/typescript-wasip1-wasm/lib/tsc.wasm',
);
const SHADER = `"use typeshade";
export function fs(): vec4 { return vec4(1, 0, 0, 1); }
`;
let made = 0;
const fresh = (): string => `${SHADER}export const n${++made}: f32 = 1.;\n`;
const FAILED_ONCE =
  'typeshade TS8081: The compiler stopped on this source after an internal failure, and it started again.';
const TOO_DEEP =
  'typeshade TS8081: The source nests too deeply for the wasm build of the compiler. Shorten the nesting.';
const RESTARTING =
  "typeshade TS8081: The compiler stopped after an internal failure, and it starts again. Compile again after 'await initCompiler()' from 'typeshade/wasm' resolves.";
const errorsOf = (source: string): string[] =>
  compile(source).diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`);

const QUIET = { stdout: (): void => undefined, stderr: (): void => undefined };

async function reactorThatTraps(
  failure: Error,
): Promise<{ arm(): void; readonly module: WebAssembly.Module }> {
  const module = new WebAssembly.Module(readFileSync(WASM_PATH));
  const instance = await instantiateWasm(module, QUIET);
  const real = instance.exports as Record<string, unknown>;
  const receive = real['receive_message'] as () => number;
  let armed = false;
  const exports = {
    ...real,
    receive_message: (): number => {
      if (armed) throw failure;
      return receive();
    },
  };
  resetCompilerTransport();
  useReactor(module, { exports });
  return { arm: () => (armed = true), module };
}

afterEach(() => {
  resetCompilerTransport();
});

describe('a wasm reactor that a trap poisons, where a synchronous start is allowed', () => {
  it.each([
    ['a trap', new WebAssembly.RuntimeError('unreachable'), FAILED_ONCE],
    ['an exit', new Error('TypeScript WASM runtime exited with code 2'), FAILED_ONCE],
    ['a stack overflow', new RangeError('Maximum call stack size exceeded'), TOO_DEEP],
  ])(
    'reports %s on the failing compile() only, and the next compile() runs',
    async (_w, failure, sentence) => {
      const reactor = await reactorThatTraps(failure);
      expect(compile(fresh()).wgsl).toBeDefined();
      reactor.arm();
      const first = compile(fresh());
      expect(first.wgsl).toBeUndefined();
      expect(first.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`)).toEqual([sentence]);
      expect(runningReactor()).toBeDefined();
      expect(stoppedReactorModule()).toBeUndefined();
      expect(compile(fresh()).wgsl).toBeDefined();
    },
  );

  it('reports a source that nests too deeply for the wasm build, and compiles the next source', async () => {
    await initCompiler(WASM_PATH);
    let nested = 'x';
    for (let i = 0; i < 2000; i++) nested = `(${nested} + 1.)`;
    const deep = `"use typeshade";\nexport function f(x: f32): f32 { return ${nested}; }\n`;
    expect(errorsOf(deep)).toEqual([TOO_DEEP]);
    expect(compile(fresh()).wgsl).toBeDefined();
  });
});

describe('a wasm reactor that a trap poisons, on a browser main thread', () => {
  it('starts again in the background, and both halves report it until initCompiler() resolves', async () => {
    const restore = replaceCompilerHost(browserLikeHost('main thread'));
    try {
      const reactor = await reactorThatTraps(new WebAssembly.RuntimeError('unreachable'));
      reactor.arm();
      expect(errorsOf(fresh())).toEqual([RESTARTING]);
      expect(reactorRestart()).toBeDefined();
      const halves = bothHalves(fresh());
      expect(halves.compiler).toEqual([RESTARTING]);
      expect(halves.editor).toEqual([RESTARTING]);
      expect(halves.hover('vec4')).toBeUndefined();
      await initCompiler();
      expect(reactorRestart()).toBeUndefined();
      expect(runningReactor()).toBeDefined();
      expect(compile(fresh()).wgsl).toBeDefined();
    } finally {
      restore();
    }
  });
});
