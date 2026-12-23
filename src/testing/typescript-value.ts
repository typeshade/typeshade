import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { compileModule } from '../core/oracle.js';
import { optimizeAt, type OptLevel } from '../core/passes/opt/optimize.js';
import { NO_LIBRARY_WARNING, bothTake, type BothHalves } from './both-halves.js';
import { withSharedApi } from '../compiler/ts/program/session.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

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
  const exports: Record<string, (...args: unknown[]) => unknown> = {};
  new Function('exports', 'f32', 'i32', 'u32', ...Object.keys(shims), js)(
    exports,
    Math.fround,
    (x: number) => Math.trunc(x) | 0,
    (x: number) => Math.trunc(x) >>> 0,
    ...Object.values(shims),
  );
  return exports;
}

export const typescriptValue = (source: string): number =>
  typescriptModule(source)['f']!() as number;

export function agreesWithTypeScript(body: string, before = ''): BothHalves {
  const source = fragmentProgram(body, before);
  const halves = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
  const want = typescriptValue(source);
  for (const level of LEVELS) {
    const oracle = compileModule(optimizeAt(halves.result.module, level), { precision: 'f32' });
    const got = oracle.fns['f']!();
    if (!Object.is(got, want))
      throw new Error(`${level} gives ${String(got)}, and TypeScript gives ${String(want)}`);
  }
  return halves;
}
