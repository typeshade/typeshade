// Verifies: Rule 7.9, Rule 8.22
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { compileModule, type CpuValue } from '../../core/oracle.js';
import { bothTake } from '../../testing/both-halves.js';
import { cpuArrays, program, zeros, type Arrays } from '../../testing/kernel-agreement.js';

const MODULE = `let M: u32 = 0;
function gi(): u32 { M += 1; return M; }
function twice(): u32 { return gi(); }
function value(d: f32): f32 { M += 1; return d; }
function maybe(d: f32): f32 | undefined { M += 1; return d; }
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
    [
      'an index that the value writes, beside a moved call',
      'out[M] += (maybe(2.) ?? 5.) + value(1.); out[1] = f32(M);',
      [3, 2, 0],
    ],
    [
      'an index that writes, beside a moved call',
      'out[gi()] += value(1.) + (maybe(2.) ?? 5.); out[0] = f32(M);',
      [3, 3, 0],
    ],
  ])('runs a value that writes, past the end of the array too, in %s', (_name, body, want) => {
    expect(first(body)).toEqual(want as unknown as CpuValue);
  });
});

describe('a stored value that writes, for each kind of element', () => {
  const run = (type: string, statement: string, element: CpuValue): unknown => {
    const source = program(
      `${MODULE}class P { v: f32; w: array<f32, 2>; }
function object(): P { M += 1; return { v: 3., w: [4., 5.] }; }
function vector(): vec3 { M += 1; return vec3(1., 2., 3.); }
function list(): array<f32, 2> { M += 1; return [4., 5.]; }
function matrix(): mat2 { M += 1; return mat2(1., 2., 3., 4.); }
export function f(q: array<${type}>, count: array<f32>) { M = 0; ${statement} count[0] = f32(M); }`,
    );
    const { module } = bothTake(source, { allowedWarnings: ['TS8070'] }).result;
    const [onTree, generated] = [compileModule, compileModuleJs].map((make) => {
      const args = [
        [structuredClone(element), structuredClone(element)],
        [0],
      ] as unknown as CpuValue[];
      make(module, { precision: 'f32' }).fns['f']!(...args);
      return args;
    });
    expect(generated).toEqual(onTree);
    return onTree;
  };
  const p = { v: 0, w: [0, 0] };

  it.each([
    ['a struct', 'P', 'q[gi()] = object();', p, { v: 3, w: [4, 5] }, 2],
    ['a struct past the end', 'P', 'q[9] = object();', p, p, 1],
    ['a vector', 'vec3', 'q[gi()] += vector();', [0, 0, 0], [1, 2, 3], 2],
    ['a vector past the end', 'vec3', 'q[7] += vector();', [0, 0, 0], [0, 0, 0], 1],
    ['an array', 'array<f32, 2>', 'q[gi()] = list();', [0, 0], [4, 5], 2],
    ['a matrix', 'mat2', 'q[gi()] = matrix();', [0, 0, 0, 0], [1, 2, 3, 4], 2],
    ['an optional value', 'f32', 'q[gi()] = maybe(7.) ?? 1.;', 0, 7, 2],
    [
      'an index inside the element',
      'array<f32, 2>',
      'q[1][gi() - 1] += f32(gi());',
      [0, 0],
      [2, 0],
      2,
    ],
    [
      'an index inside the element that the value writes',
      'array<f32, 2>',
      'q[1][M] = f32(gi());',
      [0, 0],
      [1, 0],
      1,
    ],
    ['an index inside a field', 'P', 'q[1].w[gi()] = f32(gi());', p, { v: 0, w: [0, 2] }, 2],
  ])('gives the value of TypeScript for %s', (_name, type, statement, zero, want, calls) => {
    expect(run(type, statement, zero as unknown as CpuValue)).toEqual([[zero, want], [calls]]);
  });
});

describe('what a kernel function prints', () => {
  it.each([
    ['the index of a store', 'out[say(0)] += 1.;', [0]],
    ['the value of a store past the end', 'out[say(9)] += f32(say(5));', [9, 5]],
    [
      'a predicate that stops at the second element',
      'out[0] = xs.some((x) => say(u32(x)) < 3) ? 1. : 0.;',
      [4, 2],
    ],
  ])('is printed as often as TypeScript prints it in %s', (_name, body, want) => {
    const source = program(
      `function say(k: u32): u32 { console.log(k); return k; }
export function f(out: array<f32>, xs: array<f32>) { ${body} }`,
    );
    const { module } = bothTake(source, { allowedWarnings: ['TS8070'] }).result;
    for (const make of [compileModule, compileModuleJs]) {
      const printed: unknown[] = [];
      const consoleSink = (e: { readonly args: readonly unknown[] }): void => {
        printed.push(...e.args);
      };
      make(module, { precision: 'f32', consoleSink }).fns['f']!(...arrays());
      expect(printed).toEqual(want);
    }
  });
});
