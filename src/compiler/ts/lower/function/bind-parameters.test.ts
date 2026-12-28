// Verifies: Rule 8.8
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../../testing/both-halves.js';
import {
  cpuArrays,
  glslOf,
  kernelPlan,
  program,
  typescriptArrays,
  type Arrays,
} from '../../../../testing/kernel-agreement.js';
import { lowerWgsl } from '../../../../core/backends/wgsl.js';
import { runKernelPlan } from '../../../../core/testing/kernel-plan.js';

const DATA: Arrays = [[1, 2], [0, 0], 6] as unknown as Arrays;

const OVER = 'export function f(a: array<f32>, out: array<f32>, y: f32): void {';

describe('a kernel function that writes its own number parameter writes its own copy', () => {
  it.each([
    [
      'before a loop',
      `y += 1.;\n  a.forEach((v: f32, i: i32) => { out[i] = v + y; });`,
      'float y_1 = y;',
    ],
    [
      'with an increment',
      `y++;\n  for (let i = 0; i < a.length; i++) { out[i] = a[i] + y; }`,
      'float y_1 = y;',
    ],
    [
      'beside a callback parameter of the same name',
      `y += 1.;\n  a.forEach((y: f32, i: i32) => { y *= 2.; out[i] = y; });\n  out[1] += y;`,
      'float y_1_k = y_k;',
    ],
  ])('%s', (_, body, glsl) => {
    const source = program(`${OVER}\n  ${body}\n}`);
    const m = bothTake(source).result.module;
    const want = typescriptArrays(source, DATA);
    expect(cpuArrays(m, DATA)).toEqual(want);
    const { plan } = kernelPlan(m);
    for (const level of ['O0', 'O2'] as const) {
      const module = lowerWgsl(plan.module, level);
      const run = runKernelPlan(m, 'f', { ...plan, module }, DATA);
      expect(run.arrays, level).toEqual(want.slice(0, 2));
    }
    expect(glslOf(m)).toContain(glsl);
  });
});
