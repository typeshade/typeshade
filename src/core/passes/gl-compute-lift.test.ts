// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { dispatchCompute } from '../debug/dispatch.js';
import { runGlModel } from '../testing/gl-model.js';
import { keepHelpers } from '../testing/keep-helpers.js';
import { buildGlCompute } from './gl-compute.js';

const program = (module: string, body: string): string => `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
${module}
@compute([4]) export function main(i: builtin<"local_invocation_index">) {
${body}
}
`;

const LIFTED = program(
  'const K: f32 = 1. / 0.;\nlet v: f32 = exp(100.);',
  '  v = v + f32(i);\n  workgroupBarrier();\n  out[i] = f32(i) + min(K, 4.) + min(v, 5.);',
);

describe('the WebGL2 pass program of a @compute entry that reads a lifted variable (F5)', () => {
  const { result } = bothTake(LIFTED);

  it('builds, with the lifted assignment in the first phase and the barrier cut kept', () => {
    const g = keepHelpers(buildGlCompute)(result.module, 'main');
    expect(g.vertex).toMatch(/v = exp\(/);
    expect(g.vertex).toMatch(/_k_K = /);
    expect(Object.values(g.cuts)).toContain('barrier');
  });

  it('gives the values of the oracle on the CPU model of the executor', () => {
    const oracle = { out: [0, 0, 0, 0] };
    dispatchCompute(result.module, 'main', 1, oracle, { precision: 'f32' });
    const model = { out: [0, 0, 0, 0] };
    runGlModel(result.module, 'main', 1, model);
    expect(oracle.out).toEqual([9, 10, 11, 12]);
    expect(model.out).toEqual(oracle.out);
  });

  it('gives a lifted constant and a lifted variable a value with no barrier too', () => {
    const one = bothTake(
      program('const K: f32 = sqrt(-1.);\nlet v: f32 = acos(1.5);', '  out[i] = v + K;'),
    ).result;
    expect(() => buildGlCompute(one.module, 'main')).not.toThrow();
    const model = { out: [1, 1, 1, 1] };
    runGlModel(one.module, 'main', 1, model);
    expect(model.out).toEqual([NaN, NaN, NaN, NaN]);
  });
});
