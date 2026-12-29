// Verifies: Rule 7.9, Rule 8.22
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import type { CpuValue } from '../../core/oracle.js';
import { bothTake } from '../../testing/both-halves.js';
import { cpuArrays, program, zeros, type Arrays } from '../../testing/kernel-agreement.js';

const MODULE = `let M: u32 = 0;
function gi(): u32 { M += 1; return M; }
function twice(): u32 { return gi(); }
function value(d: f32): f32 { M += 1; return d; }
`;

const arrays = (): Arrays => [zeros(3), [4, 2, 3, 1] as unknown as CpuValue];

function first(statements: string): CpuValue {
  const source = program(
    `${MODULE}export function f(out: array<f32>, xs: array<f32>) { M = 0; ${statements} }`,
  );
  const { module } = bothTake(source, { allowedWarnings: ['TS8070'] }).result;
  const generated = arrays().map((a) => [...(a as readonly number[])]) as unknown as CpuValue[];
  compileModuleJs(module, { precision: 'f32' }).fns['f']!(...generated);
  const onTree = cpuArrays(module, arrays());
  expect(generated).toEqual([...onTree]);
  return onTree[0]!;
}

describe('a store of a kernel function after its loops (issue #3406)', () => {
  it.each([
    ['a compound assignment', 'out[gi() % 3] += 1.; out[0] = f32(M);', [1, 1, 0]],
    ['an assignment', 'out[gi() % 3] = 7.; out[0] = f32(M);', [1, 7, 0]],
    ['an increment', 'out[gi() % 3]++; out[0] = f32(M);', [1, 1, 0]],
    [
      'a function that calls the writing one',
      'out[twice() % 3] += 1.; out[0] = f32(M);',
      [1, 1, 0],
    ],
    ['an index of another array', 'out[u32(xs[gi()])] += 1.; out[0] = f32(M);', [1, 0, 1]],
    [
      'a loop whose range the arrays hold',
      'for (let k: u32 = 0; k < u32(xs[1]); k++) { out[gi()] += 1.; } out[0] = f32(M);',
      [2, 1, 1],
    ],
  ])('runs an index that writes a variable of the module once in %s', (_name, body, want) => {
    expect(first(body)).toEqual(want as unknown as CpuValue);
  });

  it.each([
    ['an assignment', 'out[xs.length] = value(5.); out[0] = f32(M);', [1, 0, 0]],
    ['a compound assignment', 'out[gi() + 2] += value(5.); out[0] = f32(M);', [2, 0, 0]],
    ['a compound assignment in the array', 'out[gi()] += value(5.); out[0] = f32(M);', [2, 5, 0]],
    ['an index that the value writes', 'out[M] += f32(gi()); out[1] = f32(M);', [1, 1, 0]],
    ['two stores', 'out[gi()] += value(5.); out[gi()] += value(5.); out[0] = f32(M);', [4, 5, 0]],
  ])('runs a value that writes, past the end of the array too, in %s', (_name, body, want) => {
    expect(first(body)).toEqual(want as unknown as CpuValue);
  });
});
