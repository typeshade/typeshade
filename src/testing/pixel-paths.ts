import { expect } from 'bun:test';
import type { CpuValue } from '../core/cpu-runtime.js';
import type { ModuleDecl } from '../core/ir/index.js';
import { compileModule } from '../core/oracle.js';
import { compileModuleJs } from '../core/cpu-codegen.js';
import { startDebugSession } from '../debug/session.js';

export const PIXEL_CANVAS: readonly number[] = [2, 2];

export function pixelOfCentredUv(uv: readonly number[]): number[] {
  return [uv[0]! + 1, 1 - uv[1]!, 0, 1];
}

export function fragmentOnEveryCpuPath(
  module: ModuleDecl,
  entry: string,
  pixel: readonly number[],
): { readonly oracle: CpuValue; readonly stepped: CpuValue | undefined } {
  const oracleModule = compileModule(module, { gpuStubs: true });
  oracleModule.setBinding('size', [...PIXEL_CANVAS]);
  const jsModule = compileModuleJs(module);
  jsModule.setBinding('size', [...PIXEL_CANVAS]);
  const args = [[...pixel]] as never[];
  const oracle = oracleModule.fns[entry]!(...args) as CpuValue;
  expect(jsModule.fns[entry]!(...args)).toEqual(oracle);
  const session = startDebugSession(module, entry, args, {
    bindings: { size: [...PIXEL_CANVAS] },
  });
  session.continue();
  expect(session.done).toBe(true);
  return { oracle, stepped: session.result };
}
