import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../oracle.js';
import type { CpuValue } from '../cpu-runtime.js';
import { lowerKernel } from '../passes/kernel-lower.js';
import { proveKernels } from '../passes/parallel-loop.js';
import { copy, runKernelPlan } from './kernel-plan.js';

const HEADER = '"use typeshade";\n';
const HARNESS_NAMES = ['_out', '_in'];

describe('a scalar parameter with the name of a harness argument keeps its authored value (#2225)', () => {
  for (const name of HARNESS_NAMES) {
    it(`${name}: the plan computes what the CPU oracle computes`, () => {
      const source = `export function k(a: array<f32>, out: array<f32>, ${name}: f32): void { for (let i: u32 = 0; i < out.length; i++) { out[i] = a[i] * ${name}; } }`;
      bothTake(HEADER + source);
      const r = compile(HEADER + source);
      expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
      const f = r.module.funcs.find((x) => x.name === 'k')!;
      const plan = lowerKernel(f, r.module, proveKernels(r.module)[0]!);
      if ('noGpu' in plan) throw new Error(plan.noGpu);
      const args: CpuValue[] = [[1, 2, 3, 4], [0, 0, 0, 0], 3];
      const cpu = args.map(copy);
      compileModule(r.module, { precision: 'f32' }).fns.k!(...cpu);
      expect(cpu[1]).toEqual([3, 6, 9, 12]);
      expect(runKernelPlan(r.module, 'k', plan, args).arrays[1]).toEqual([3, 6, 9, 12]);
    });
  }
});
