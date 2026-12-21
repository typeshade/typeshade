// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { dispatchCompute } from '../../core/debug/dispatch.js';
import { runGlModel } from '../../core/testing/gl-model.js';

const program = (module: string, local: string, value = 'X * 0.'): string => `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
${module}
@compute([4]) export function main(i: builtin<"local_invocation_index">) {
${local}  out[i] = ${value};
}
`;

const run = (source: string): [number[], number[]] => {
  const { result } = bothTake(source);
  const oracle = { out: [1, 1, 1, 1] };
  dispatchCompute(result.module, 'main', 1, oracle, { precision: 'f32' });
  const model = { out: [1, 1, 1, 1] };
  runGlModel(result.module, 'main', 1, model);
  return [oracle.out, model.out];
};

describe('the f32 oracle rounds the initializer of a module variable', () => {
  const NAN = [NaN, NaN, NaN, NaN];

  it('rounds a module variable the way it rounds a local and a module constant', () => {
    expect(run(program('', '  let X: f32 = exp(100.);\n'))).toEqual([NAN, NAN]);
    expect(run(program('const X: f32 = exp(100.);', ''))).toEqual([NAN, NAN]);
    expect(run(program('let X: f32 = exp(100.);', ''))).toEqual([NAN, NAN]);
  });

  it('rounds the initializer that needs no lift too', () => {
    expect(run(program('let X: f32 = 3e38 * 10.;', ''))).toEqual([NAN, NAN]);
    const zeros = [0, 0, 0, 0];
    expect(run(program('let X: f32 = 16777217.;', '', 'X - 16777216.'))).toEqual([zeros, zeros]);
    expect(run(program('const X: f32 = 16777217.;', '', 'X - 16777216.'))).toEqual([zeros, zeros]);
  });
});
