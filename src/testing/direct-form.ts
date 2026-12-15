import { emitModuleAt } from '../core/backends/wgsl.js';
import { compileModule } from '../core/oracle.js';
import { compileModuleJs } from '../core/cpu-codegen.js';
import { bothTake, type BothHalves } from './both-halves.js';

export type Level = 'O0' | 'O1' | 'O2';

export const LEVELS: readonly Level[] = ['O0', 'O1', 'O2'];

export const formEntry = (expr: string, before = '', module = ''): string => `"use typeshade"
${module}
@fragment export function fs(uv: location<0, vec2>): vec4 {
${before}  return vec4(${expr}, 0., 0., 1.);
}
`;

export function takeForm(expr: string, before = '', module = ''): BothHalves {
  return bothTake(formEntry(expr, before, module));
}

export function wgslAt(halves: BothHalves, level: Level): string {
  return emitModuleAt(halves.result.module, level);
}

export interface EngineValues {
  readonly tree: number;
  readonly js: number;
}

export function valueAt(halves: BothHalves, x: number): EngineValues {
  const read = (out: unknown): number => (out as number[])[0]!;
  const tree = compileModule(halves.result.module, { gpuStubs: true }).fns['fs']!([x, 0.5]);
  const js = compileModuleJs(halves.result.module, { gpuStubs: true }).fns['fs']!([x, 0.5]);
  return { tree: read(tree), js: read(js) };
}

export function expectValue(halves: BothHalves, x: number): number {
  const { tree, js } = valueAt(halves, x);
  if (!Object.is(tree, js)) throw new Error(`the engines differ: tree ${tree}, js ${js}`);
  return tree;
}
