import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { instantiateWasm } from 'typescript/wasm';
import { afterEach, describe, expect, it } from 'vitest';
import { bothHalves } from '../../../testing/both-halves.js';
import { initCompiler } from '../../../wasm.js';
import { compile } from '../compile.js';
import { resetCompilerTransport } from './init-compiler.js';
import { runningReactor, stoppedReactorModule, useReactor } from './wasm-reactor.js';

const WASM_PATH = createRequire(import.meta.url).resolve(
  '@typescript/typescript-wasip1-wasm/lib/tsc.wasm',
);
const SHADER = `"use typeshade";
export function fs(): vec4 { return vec4(1, 0, 0, 1); }
`;
let made = 0;
const fresh = (): string => `${SHADER}export const n${++made}: f32 = 1.;\n`;
const STOPPED =
  "typeshade TS8081: The compiler stopped after an internal failure. Call 'await initCompiler()' from 'typeshade/wasm' again before compile().";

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

describe('a wasm reactor that a trap poisons', () => {
  it.each([
    ['a trap', new WebAssembly.RuntimeError('unreachable')],
    ['a stack overflow', new RangeError('Maximum call stack size exceeded')],
    ['an exit', new Error('TypeScript WASM runtime exited with code 2')],
  ])('reports TS8081 from the first compile() that %s stops', async (_what, failure) => {
    const reactor = await reactorThatTraps(failure);
    expect(compile(fresh()).wgsl).toBeDefined();
    reactor.arm();
    const first = compile(fresh());
    expect(first.wgsl).toBeUndefined();
    expect(first.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`)).toEqual([STOPPED]);
    expect(runningReactor()).toBeUndefined();
    expect(stoppedReactorModule()).toBe(reactor.module);
  });

  it('keeps TS8081 in both halves until initCompiler() starts the kept module again', async () => {
    const reactor = await reactorThatTraps(new WebAssembly.RuntimeError('unreachable'));
    reactor.arm();
    compile(fresh());
    const halves = bothHalves(fresh());
    expect(halves.compiler).toEqual([STOPPED]);
    expect(halves.editor).toEqual([STOPPED]);
    expect(halves.hover('vec4')).toBeUndefined();
    await initCompiler();
    expect(runningReactor()).toBeDefined();
    expect(compile(fresh()).wgsl).toBeDefined();
  });
});
