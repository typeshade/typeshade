import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { expect } from 'bun:test';
import { emitGlslModule } from '../core/backends/glsl.js';
import { emitModuleAt, lowerWgsl } from '../core/backends/wgsl.js';
import type { ModuleDecl } from '../core/ir/index.js';
import { compileModule, type CpuValue } from '../core/oracle.js';
import { lowerKernelGl } from '../core/passes/kernel-lower.js';
import { lowerKernelPruned } from '../core/passes/kernel-prune.js';
import { proveKernels } from '../core/passes/parallel-loop.js';
import { copy, runKernelPlan } from '../core/testing/kernel-plan.js';
import { bothTake } from './both-halves.js';
import { withSharedApi } from '../compiler/ts/program/session.js';

const LEVELS = ['O0', 'O1', 'O2'] as const;

export type Arrays = readonly CpuValue[];

export const program = (body: string): string => `"use typeshade";\n${body}\n`;
export const zeros = (n: number): CpuValue => new Array<number>(n).fill(0) as unknown as CpuValue;
export const ramp = (n: number, by: number): CpuValue =>
  Array.from({ length: n }, (_, i) => ((i * 7) % 11) * by - 2) as unknown as CpuValue;

export function typescriptArrays(source: string, args: Arrays): Arrays {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, (...a: unknown[]) => unknown> = {};
  new Function('exports', 'f32', 'u32', 'i32', 'select', 'max', js)(
    exports,
    Math.fround,
    (v: number) => v >>> 0,
    (v: number) => v | 0,
    (no: unknown, yes: unknown, when: boolean) => (when ? yes : no),
    Math.max,
  );
  const values = args.map(copy);
  exports['f']!(...values);
  return values;
}

export function cpuArrays(m: ModuleDecl, args: Arrays): Arrays {
  const values = args.map(copy);
  compileModule(m, { precision: 'f32' }).fns['f']!(...values);
  return values;
}

export function kernelPlan(m: ModuleDecl) {
  const f = m.funcs.find((x) => x.name === 'f')!;
  const proof = proveKernels(m).find((p) => p.fn === 'f')!;
  const plan = lowerKernelPruned(f, m, proof);
  if ('noGpu' in plan) throw new Error(plan.noGpu);
  return { f, proof, plan };
}

export function agrees(body: string, args: Arrays): ModuleDecl {
  const source = program(body);
  const m = bothTake(source).result.module;
  const want = typescriptArrays(source, args);
  expect(cpuArrays(m, args)).toEqual(want);
  const { plan } = kernelPlan(m);
  for (const level of LEVELS) {
    const module = lowerWgsl(plan.module, level);
    expect(runKernelPlan(m, 'f', { ...plan, module }, args).arrays, level).toEqual(want);
    expect(emitModuleAt(plan.module, level), level).not.toMatch(/fn [^{]*: array<[^,>]*>[,)]/);
  }
  return m;
}

export function glslOf(m: ModuleDecl): string {
  const { f, proof } = kernelPlan(m);
  const gl = lowerKernelGl(f, m, proof);
  if ('noWebgl2' in gl) throw new Error(gl.noWebgl2);
  return emitGlslModule(gl.loops[0]!.module, 'fragment');
}
