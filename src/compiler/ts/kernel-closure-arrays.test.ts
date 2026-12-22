// Verifies: Rule 8.17
import ts from 'typescript';
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../testing/both-halves.js';
import { emitGlslModule } from '../../core/backends/glsl.js';
import { emitModule, emitModuleAt, lowerWgsl } from '../../core/backends/wgsl.js';
import type { ModuleDecl } from '../../core/ir/index.js';
import { compileModule, type CpuValue } from '../../core/oracle.js';
import { lowerKernelGl } from '../../core/passes/kernel-lower.js';
import { lowerKernelPruned } from '../../core/passes/kernel-prune.js';
import { proveKernels } from '../../core/passes/parallel-loop.js';
import { copy, runKernelPlan } from '../../core/testing/kernel-plan.js';

const LEVELS = ['O0', 'O1', 'O2'] as const;

type Arrays = readonly CpuValue[];

const program = (body: string): string => `"use typeshade";\n${body}\n`;
const zeros = (n: number): CpuValue => new Array<number>(n).fill(0) as unknown as CpuValue;
const ramp = (n: number, by: number): CpuValue =>
  Array.from({ length: n }, (_, i) => ((i * 7) % 11) * by - 2) as unknown as CpuValue;

function typescriptArrays(source: string, args: Arrays): Arrays {
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports: Record<string, (...a: unknown[]) => unknown> = {};
  new Function('exports', 'f32', 'u32', js)(exports, Math.fround, (v: number) => v >>> 0);
  const values = args.map(copy);
  exports['f']!(...values);
  return values;
}

function cpuArrays(m: ModuleDecl, args: Arrays): Arrays {
  const values = args.map(copy);
  compileModule(m, { precision: 'f32' }).fns['f']!(...values);
  return values;
}

function kernelPlan(m: ModuleDecl) {
  const f = m.funcs.find((x) => x.name === 'f')!;
  const proof = proveKernels(m).find((p) => p.fn === 'f')!;
  const plan = lowerKernelPruned(f, m, proof);
  if ('noGpu' in plan) throw new Error(plan.noGpu);
  return { f, proof, plan };
}

const takesRuntimeArray = (m: ModuleDecl): string[] =>
  m.funcs
    .filter((f) => f.params.some((p) => p.type.kind === 'array' && p.type.size === undefined))
    .map((f) => f.name);

function agrees(body: string, args: Arrays): ModuleDecl {
  const source = program(body);
  const m = bothTake(source).result.module;
  const want = typescriptArrays(source, args);
  expect(cpuArrays(m, args)).toEqual(want);
  const { plan } = kernelPlan(m);
  for (const level of LEVELS) {
    const module = lowerWgsl(plan.module, level);
    expect(takesRuntimeArray(module), level).toEqual([]);
    expect(runKernelPlan(m, 'f', { ...plan, module }, args).arrays, level).toEqual(want);
    expect(emitModuleAt(plan.module, level), level).not.toMatch(/fn [^{]*: array<[^,>]*>[,)]/);
  }
  return m;
}

function glslOf(m: ModuleDecl): string {
  const { f, proof } = kernelPlan(m);
  const gl = lowerKernelGl(f, m, proof);
  if ('noWebgl2' in gl) throw new Error(gl.noWebgl2);
  return emitGlslModule(gl.loops[0]!.module, 'fragment');
}

describe('a closure of a kernel function reads an array parameter (issue #1244)', () => {
  it('gives the value of TypeScript for a closure with a loop, at every level', () => {
    const m = agrees(
      `export function f(out: array<f32>, xs: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    const sum = (k: u32): f32 => {
      let s = 0.;
      for (let d: u32 = 0; d < 4; d++) { s += xs[k + d]; }
      return s;
    };
    out[i] = sum(i) - sum(i + 1);
  }
}`,
      [zeros(9), ramp(16, 0.5)],
    );
    expect(emitModuleAt(kernelPlan(m).plan.module, 'O0')).toContain('fn f_sum(k: u32) -> f32');
    expect(glslOf(m)).toContain('float f_sum(uint k)');
  });

  it('keeps nested closures over two arrays apart', () => {
    const m = agrees(
      `export function f(out: array<f32>, xs: array<f32>, ys: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    const at = (k: u32): f32 => { if (xs[k] > 0.) { return ys[k]; } return xs[k + 1]; };
    const both = (k: u32): f32 => {
      const less = (j: u32): f32 => at(j) - ys[j];
      return less(k) * 2. + at(k + 1);
    };
    out[i] = both(i);
  }
}`,
      [zeros(9), ramp(16, 0.5), ramp(16, -0.25)],
    );
    expect(glslOf(m)).not.toMatch(/\[\]/);
  });

  it('reads a field of an array of structs', () => {
    const cells = Array.from({ length: 10 }, (_, i) => ({ kind: i % 3, w: i * 0.5 }));
    const m = agrees(
      `class Cell { kind: u32 = 0; w: f32 = 0.; }
export function f(out: array<f32>, cells: array<Cell>) {
  for (let i: u32 = 0; i < out.length; i++) {
    const weight = (k: u32): f32 => { if (cells[k].kind == 1) { return cells[k].w; } return -1.; };
    out[i] = weight(i) + weight(i + 1);
  }
}`,
      [zeros(9), cells as unknown as CpuValue],
    );
    expect(glslOf(m)).not.toMatch(/\[\]/);
  });

  it('hands two closures over two arrays to one function of the module', () => {
    agrees(
      `function twice(k: u32, read: (index: u32) => f32): f32 {
  let s = 0.;
  for (let d: u32 = 0; d < 2; d++) { s += read(k + d); }
  return s;
}
export function f(out: array<f32>, xs: array<f32>, ys: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = twice(i, (k: u32): f32 => xs[k]) - twice(i, (k: u32): f32 => ys[k]);
  }
}`,
      [zeros(9), ramp(16, 0.5), ramp(16, -0.25)],
    );
  });

  it('keeps a parameter and a block local that have the name of a captured array', () => {
    agrees(
      `export function f(out: array<f32>, xs: array<f32>, ys: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    const at = (k: u32): f32 => { if (xs[k] > 0.) { return xs[k]; } return 0.5; };
    const mixed = (xs: u32): f32 => {
      let s = at(xs) + ys[xs];
      { const ys = 3.; for (let d: u32 = 0; d < 3; d++) { s += at(d) * ys; } }
      return s + ys[xs + 1];
    };
    out[i] = mixed(i);
  }
}`,
      [zeros(9), ramp(16, 0.5), ramp(16, -0.25)],
    );
  });

  it('keeps the module of an entry valid beside such a kernel function', () => {
    const m = bothTake(
      program(`declare const buf: storage<array<f32>, 'read_write'>;
export function f(out: array<f32>, xs: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) { const at = (k: u32): f32 => xs[k]; out[i] = at(i); }
}
@compute([64])
export function main(id: builtin<'global_invocation_id'>) { buf[id.x] = 1.; }`),
    ).result.module;
    const wgsl = emitModule(m);
    expect(wgsl).toContain('fn main(');
    expect(wgsl).not.toContain('f_at');
  });
});

describe('a closure of a kernel function writes an array parameter (issue #1244)', () => {
  const source = program(`export function f(out: array<f32>, xs: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    const put = (k: u32, v: f32) => { out[k] = v; };
    put(i, xs[i] * 2.);
  }
}`);

  it('runs on the CPU tier with the value of TypeScript, and both halves say so', () => {
    const halves = bothHalves(source);
    const said =
      'This loop runs on the CPU because line 5 writes "out", an element two iterations can ' +
      'share. Write at an index made from "i".';
    expect(halves.result.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([
      `TS8070 ${said}`,
    ]);
    expect(halves.editor).toEqual([`typeshade TS8070: ${said}`]);
    const args = [zeros(9), ramp(9, 0.5)];
    expect(cpuArrays(halves.result.module, args)).toEqual(typescriptArrays(source, args));
  });
});
