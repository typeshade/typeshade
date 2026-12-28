import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { instantiateWasm } from 'typescript/wasm';
import { afterEach, describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../testing/both-halves.js';
import { initCompiler } from '../../../wasm.js';
import { compile } from '../compile.js';
import { browserLikeHost } from '../../../testing/browser-like-host.js';
import { replaceCompilerHost } from './compiler-host.js';
import { createTypeshadeLanguageService } from '../../../language-service/service.js';
import { resetCompilerTransport } from './init-compiler.js';
import { lastReactorStops } from './reactor-stop.js';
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
const TOO_DEEP =
  'typeshade TS8081: The source nests too deeply for the wasm build of the compiler. Shorten the nesting.';
const RESTARTING =
  "typeshade TS8081: The compiler stopped after an internal failure, and it starts again. Compile again after 'await initCompiler()' from 'typeshade/wasm' resolves.";
const errorsOf = (source: string): string[] =>
  compile(source).diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`);

async function reactorThatTrapsAt(message: number): Promise<() => number> {
  let calls = 0;
  const module = new WebAssembly.Module(readFileSync(WASM_PATH));
  const { exports } = await instantiateWasm(module, QUIET);
  const real = exports as Record<string, unknown>;
  const receive = real['receive_message'] as () => number;
  resetCompilerTransport();
  useReactor(module, {
    exports: {
      ...real,
      receive_message: (): number => {
        if (++calls >= message) throw new WebAssembly.RuntimeError('unreachable');
        return receive();
      },
    },
  });
  return () => calls;
}

function editorErrors(source: string): string[] {
  const service = createTypeshadeLanguageService();
  service.openDocument('trap.shade.ts', source);
  try {
    return service.getDiagnostics('trap.shade.ts').map((d) => d.message);
  } finally {
    service.closeDocument('trap.shade.ts');
  }
}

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
    ['a trap', new WebAssembly.RuntimeError('unreachable')],
    ['an exit', new Error('TypeScript WASM runtime exited with code 2')],
  ])('runs the compile() that %s stopped once more, in both halves', async (_what, failure) => {
    const source = fresh();
    const expected = compile(source);
    for (const run of [
      () => expect(compile(source).wgsl).toBe(expected.wgsl!),
      () => expect(bothHalves(source)).toMatchObject({ compiler: [], editor: [] }),
      () => expect(editorErrors(source)).toEqual([]),
    ]) {
      const reactor = await reactorThatTraps(failure);
      expect(compile(fresh()).wgsl).toBeDefined();
      const stops = lastReactorStops().at(-1);
      reactor.arm();
      run();
      expect(lastReactorStops().at(-1)).not.toBe(stops);
      expect(runningReactor()).toBeDefined();
      expect(stoppedReactorModule()).toBeUndefined();
    }
  });

  it('gives the result for a stop at each message of a compile(), the release of its snapshot included', async () => {
    const source = fresh();
    const calls = await reactorThatTrapsAt(Infinity);
    const expected = compile(source).wgsl;
    const messages = calls();
    expect(messages).toBeGreaterThan(3);
    for (let at = 1; at <= messages; at++) {
      await reactorThatTrapsAt(at);
      const before = lastReactorStops().at(-1);
      expect(compile(source).wgsl).toBe(expected!);
      expect(lastReactorStops().at(-1)).not.toBe(before);
      expect(runningReactor()).toBeDefined();
    }
  });

  it('closes a document when the reactor stops during the release of its snapshot', async () => {
    const reactor = await reactorThatTraps(new WebAssembly.RuntimeError('unreachable'));
    const service = createTypeshadeLanguageService();
    service.openDocument('trap.shade.ts', fresh());
    expect(service.getDiagnostics('trap.shade.ts')).toEqual([]);
    reactor.arm();
    service.closeDocument('trap.shade.ts');
    expect(compile(fresh()).wgsl).toBeDefined();
  });

  it('records one stop for one trap inside a request of the editor', async () => {
    const reactor = await reactorThatTraps(new WebAssembly.RuntimeError('unreachable'));
    expect(compile(fresh()).wgsl).toBeDefined();
    const before = lastReactorStops().at(-1);
    reactor.arm();
    expect(editorErrors(fresh())).toEqual([]);
    const stops = lastReactorStops();
    expect(stops.slice(before === undefined ? 0 : stops.indexOf(before) + 1)).toHaveLength(1);
  });

  it('reports a stack overflow on the failing compile() only, and the next compile() runs', async () => {
    const reactor = await reactorThatTraps(new RangeError('Maximum call stack size exceeded'));
    reactor.arm();
    expect(errorsOf(fresh())).toEqual([TOO_DEEP]);
    expect(runningReactor()).toBeDefined();
    expect(compile(fresh()).wgsl).toBeDefined();
  });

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
