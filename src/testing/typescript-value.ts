import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { compileModuleJs } from '../core/cpu-codegen.js';
import { compileModule } from '../core/oracle.js';
import { optimizeAt } from '../core/passes/opt/optimize.js';
import { NO_LIBRARY_WARNING, bothTake, type BothHalves } from './both-halves.js';
import { LEVELS, type Level } from './direct-form.js';
import { withSharedApi } from '../compiler/ts/program/session.js';

type HostFunction = (...args: readonly number[]) => number;

const VALUES = {
  f32: Math.fround,
  i32: (v: number): number => Math.trunc(v) | 0,
  u32: (v: number): number => Math.trunc(v) >>> 0,
  max: Math.max,
  select: (no: unknown, yes: unknown, when: boolean): unknown => (when ? yes : no),
};

export const fragmentProgram = (body: string, before = ''): string =>
  '"use typeshade"\n' +
  before +
  `export function f(): f32 {\n${body}\n}\n` +
  '@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {\n' +
  '  return vec4(f(), 0., 0., 1.);\n}\n';

export function typescriptModule(
  source: string,
  shims: Readonly<Record<string, unknown>> = {},
): Record<string, (...args: unknown[]) => unknown> {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const values = { ...VALUES, ...shims };
  const exports: Record<string, (...args: unknown[]) => unknown> = {};
  new Function(...Object.keys(values), `return (exports) => {${js}\n};`)(...Object.values(values))(
    exports,
  );
  return exports;
}

export const typescriptValue = (
  source: string,
  fn = 'f',
  args: readonly number[] = [],
  shims: Readonly<Record<string, unknown>> = {},
): number => typescriptModule(source, shims)[fn]!(...args) as number;

export function* engineRuns(
  module: NonNullable<BothHalves['result']['module']>,
  fn: string,
  args: readonly number[],
): Generator<{ level: Level; engine: 'tree' | 'js'; value: number }> {
  for (const level of LEVELS) {
    const optimized = optimizeAt(module, level);
    for (const [engine, compiled] of [
      ['tree', compileModule(optimized, { precision: 'f32' })],
      ['js', compileModuleJs(optimized, { precision: 'f32' })],
    ] as const) {
      yield { level, engine, value: (compiled.fns[fn] as HostFunction)(...args) };
    }
  }
}

export function takesAsTypeScript(
  source: string,
  fn: string,
  args: readonly number[],
  want: number,
  allowedWarnings: readonly string[] = [],
  shims: Readonly<Record<string, unknown>> = {},
): BothHalves {
  const halves = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING, ...allowedWarnings] });
  const host = typescriptValue(source, fn, args, shims);
  if (!Object.is(host, want)) throw new Error(`TypeScript gives ${host}, not ${want}`);
  givesOnEachEngine(halves, fn, args, want);
  return halves;
}

export function givesOnEachEngine(
  halves: BothHalves,
  fn: string,
  args: readonly number[],
  want: number,
): void {
  for (const run of engineRuns(halves.result.module!, fn, args)) {
    if (!Object.is(run.value, want))
      throw new Error(`${run.level} ${run.engine} gives ${run.value}, not ${want}`);
  }
}

export function agreesWithTypeScript(
  body: string,
  before = '',
  allowedWarnings: readonly string[] = [],
): BothHalves {
  const source = fragmentProgram(body, before);
  return takesAsTypeScript(source, 'f', [], typescriptValue(source), allowedWarnings);
}
