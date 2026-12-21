// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { resolve } from 'node:path';
import { compileModule } from '../../core/oracle.js';
import { lowerKernel } from '../../core/passes/kernel-lower.js';
import { proveKernels } from '../../core/passes/parallel-loop.js';
import { copy, runKernelPlan } from '../../core/testing/kernel-plan.js';
import type { CpuValue } from '../../core/cpu-runtime.js';
import { bothTake } from '../../testing/both-halves.js';
import { compile } from './compile.js';
import { hostFace } from './host-face.js';

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');
const HEADER = '"use typeshade";\n';

const SUM = 'for (let i: u32 = 0; i < xs.length; i++) s += xs[i];';
const PUSH = 'for (let i: u32 = 0; i < xs.length; i++) { if (xs[i] > 0.) list.push(xs[i]); }';

interface Case {
  readonly source: string;
  readonly args: CpuValue[];
  readonly want: number;
  readonly pushing?: boolean;
}

const CASES: Readonly<Record<string, Case>> = {
  'a scalar parameter named like the folded sum': {
    source: `export function f(xs: array<f32>, _t0_s: u32): f32 { let s = 0.; ${SUM} return s + f32(_t0_s); }`,
    args: [[1, 2, 3], 100],
    want: 106,
  },
  'a scalar parameter named like the folded push count': {
    source: `export function f(xs: array<f32>, list: array<f32>, _t0_push_list: u32): u32 { ${PUSH} return list.length + _t0_push_list; }`,
    args: [[1, -1, 3], [], 100],
    want: 102,
    pushing: true,
  },
  'a local after the loop named like the folded sum': {
    source: `export function f(xs: array<f32>): f32 { let s = 0.; ${SUM} let _t0_s = 100.; return s + _t0_s; }`,
    args: [[1, 2, 3]],
    want: 106,
  },
  'control, a local inside the loop named like the folded sum is unaffected': {
    source: `export function f(xs: array<f32>): f32 { let s = 0.; for (let i: u32 = 0; i < xs.length; i++) { let _t0_s = xs[i] * 2.; s += _t0_s; } return s; }`,
    args: [[1, 2, 3]],
    want: 12,
  },
  'a local after the loop named like the folded push count': {
    source: `export function f(xs: array<f32>, list: array<f32>): u32 { ${PUSH} let _t0_push_list: u32 = 100; return list.length + _t0_push_list; }`,
    args: [[1, -1, 3], []],
    want: 102,
    pushing: true,
  },
  'a scalar parameter named like the sum of the second loop': {
    source: `export function f(xs: array<f32>, _t1_u: u32): f32 { let s = 0.; ${SUM} let u = 0.; for (let j: u32 = 0; j < xs.length; j++) u += xs[j] * 2.; return s + u + f32(_t1_u); }`,
    args: [[1, 2, 3], 100],
    want: 118,
  },
  'a parameter named like the folded sum, with a store into an array after the loop': {
    source: `export function f(xs: array<f32>, out: array<f32>, _t0_s: u32): f32 { let s = 0.; ${SUM} out[0] = s; return s + f32(_t0_s); }`,
    args: [[1, 2, 3], [0], 100],
    want: 106,
  },
  'two parameters that the fresh names would meet': {
    source: `export function f(xs: array<f32>, _t0_s: u32, _t0_s_1: u32): f32 { let s = 0.; ${SUM} return s + f32(_t0_s) + f32(_t0_s_1) * 1000.; }`,
    args: [[1, 2, 3], 100, 1],
    want: 1106,
  },
};

function face(source: string, fuse: boolean): void {
  const f = hostFace(HEADER + source, { fileName: '/app/m.shade.ts', runtime: RUNTIME, fuse });
  expect(f.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const kernel = f.exports?.find((e) => e.kind === 'kernel')?.face as unknown as {
    noGpu?: string;
  };
  expect(kernel.noGpu).toBeUndefined();
}

function tailRun(source: string, args: CpuValue[], folded: CpuValue[]): CpuValue | undefined {
  const r = compile(HEADER + source);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const f = r.module.funcs.find((x) => x.name === 'f')!;
  const plan = lowerKernel(f, r.module, proveKernels(r.module)[0]!);
  if ('noGpu' in plan) throw new Error(plan.noGpu);
  const funcs = [...r.module.funcs, ...plan.ranges];
  const host = compileModule({ ...r.module, funcs }, { precision: 'f32' });
  return host.fns[plan.tail!]!(...args, ...folded);
}

describe('a name the tail of a kernel adds never takes the name of an authored name (Rule 3.2, #2228)', () => {
  for (const [shape, c] of Object.entries(CASES)) {
    it(`${shape}: the plan gives what the CPU tier gives`, () => {
      bothTake(HEADER + c.source);
      const r = compile(HEADER + c.source);
      expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
      const f = r.module.funcs.find((x) => x.name === 'f')!;
      const plan = lowerKernel(f, r.module, proveKernels(r.module)[0]!);
      if ('noGpu' in plan) throw new Error(plan.noGpu);
      const cpu = compileModule(r.module, { precision: 'f32' }).fns.f!(...c.args.map(copy));
      expect(cpu).toBe(c.want);
      const held = c.pushing ? { list: { words: [0], offset: 0 } } : undefined;
      expect(runKernelPlan(r.module, 'f', plan, c.args, undefined, held).result).toBe(c.want);
    });
  }

  for (const fuse of [false, true]) {
    it(`the host face of a kernel with a parameter named like a folded value takes the GPU tier, fuse ${fuse ? 'on' : 'off'}`, () => {
      face(CASES['a scalar parameter named like the folded sum']!.source, fuse);
    });
  }

  const COLLECTIONS: Readonly<
    Record<string, { source: string; held: () => CpuValue; added: () => CpuValue }>
  > = {
    'a Set parameter named like the folded sum': {
      source: `export function f(xs: array<u32>, _t0_s: Set<u32>): u32 { let s: u32 = 0; ${SUM} for (let j: u32 = 0; j < xs.length; j++) { _t0_s.add(xs[j]); } return s * 1000 + _t0_s.size; }`,
      held: () => new Set([5, 6]) as unknown as CpuValue,
      added: () => new Set([5, 6, 1, 2, 3]) as unknown as CpuValue,
    },
    'a Map parameter named like the folded sum': {
      source: `export function f(xs: array<u32>, _t0_s: Map<u32, u32>): u32 { let s: u32 = 0; ${SUM} for (let j: u32 = 0; j < xs.length; j++) { _t0_s.set(xs[j], 1); } return s * 1000 + _t0_s.size; }`,
      held: () =>
        new Map([
          [5, 1],
          [6, 1],
        ]) as unknown as CpuValue,
      added: () => new Map([5, 6, 1, 2, 3].map((k) => [k, 1])) as unknown as CpuValue,
    },
  };
  for (const [shape, c] of Object.entries(COLLECTIONS)) {
    it(`${shape}: the tail gives what the CPU tier gives`, () => {
      bothTake(HEADER + c.source);
      const r = compile(HEADER + c.source);
      const xs = [1, 2, 3] as unknown as CpuValue;
      const cpu = compileModule(r.module, { precision: 'f32' }).fns.f!(copy(xs), c.held());
      expect(cpu).toBe(6005);
      const lengths = { length: 3 } as unknown as CpuValue;
      expect(tailRun(c.source, [lengths, c.added()], [6, 3])).toBe(6005);
    });
  }
});
