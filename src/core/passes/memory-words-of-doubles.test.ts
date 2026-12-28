// Verifies: Rule 4.8, Rule 8.24, Rule 11.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import type { CpuValue } from '../cpu-runtime.js';
import { dispatchCompute } from '../debug/dispatch.js';
import { runGlModel } from '../testing/gl-model.js';
import { buildGlCompute } from './gl-compute.js';

type Memory = Readonly<Record<string, unknown>>;

function onBoth(
  declared: string,
  body: string,
  given: Memory,
): Readonly<Record<'oracle' | 'model', Memory>> {
  const source = `"use typeshade";
${declared}
@compute([1])
export function run(gid: builtin<"global_invocation_id">): void {
  const i = gid.x;
  ${body}
}
`;
  const { module } = bothTake(source).result;
  const bindings = given as Record<string, CpuValue>;
  const [oracle, model] = [structuredClone(bindings), structuredClone(bindings)];
  dispatchCompute(module, 'run', 1, oracle, { precision: 'f64' });
  runGlModel(module, 'run', 1, model, { precision: 'f64' });
  expect(() => buildGlCompute(module, 'run')).not.toThrow();
  return { oracle, model };
}

const FINE = 1 + 2 ** -30;
const counted = (n: number, by = 1): number[] => Array.from({ length: n }, (_, k) => (k + 1) * by);
const isColumn = (n: number, c: number) => (k: number) => Math.floor((k - 1) / n) === c;

describe.each([2, 3, 4])('a matrix of doubles with %d columns in WebGL2 storage', (n) => {
  const matrix = `mat${n}<f64>`;
  const stored = `declare const ms: storage<array<${matrix}>, "read_write">;
declare const xs: storage<array<f64>, "read_write">;`;
  const size = n * n;

  it('gives each element, each column and the whole matrix', () => {
    const { oracle, model } = onBoth(
      stored,
      `for (let k: u32 = 0; k < ${size}; k++) { xs[k] = ms[i][k / ${n}][k % ${n}]; }
  const last = ms[i + 1][${n - 1}];
  for (let k: u32 = 0; k < ${n}; k++) { xs[${size} + k] = last[k]; }
  const whole = transpose(ms[i + 1]);
  xs[${size + n}] = whole[${n - 1}][0];`,
      { ms: [counted(size), counted(size, FINE)], xs: Array(size + n + 1).fill(0) },
    );
    expect(model).toEqual(oracle);
    expect(model['xs']).toEqual([
      ...counted(size),
      ...counted(size)
        .filter(isColumn(n, n - 1))
        .map((k) => k * FINE),
      n * FINE,
    ]);
  });

  it('takes an element, a column and a whole matrix', () => {
    const { oracle, model } = onBoth(
      stored,
      `ms[i][1][0] = 70. * ${FINE};
  ms[i + 1][${n - 1}] = vec${n}f64(${FINE});
  ms[i + 2] = ms[i + 3] * 2.;`,
      { ms: Array.from({ length: 4 }, () => counted(size)), xs: [0] },
    );
    expect(model).toEqual(oracle);
    expect(model['ms']).toEqual([
      counted(size).map((k) => (k === n + 1 ? 70 * FINE : k)),
      counted(size).map((k) => (isColumn(n, n - 1)(k) ? FINE : k)),
      counted(size).map((k) => k * 2),
      counted(size),
    ]);
  });
});

describe('a matrix of doubles in the other memory of a WebGL2 compute entry', () => {
  it('keeps its place in a struct, and the fields after it theirs', () => {
    const { oracle, model } = onBoth(
      `class Pose { turn: mat3<f64>; weight: f64; }
declare const poses: storage<array<Pose>, "read_write">;`,
      `poses[i].turn[2] = poses[i + 1].turn[0];
  poses[i + 1].weight = poses[i].turn[1][2] + poses[i].weight;`,
      {
        poses: [
          { turn: counted(9), weight: 0.5 },
          { turn: counted(9, FINE), weight: 0 },
        ],
      },
    );
    expect(model).toEqual(oracle);
    expect(model['poses']).toEqual([
      { turn: [1, 2, 3, 4, 5, 6, FINE, 2 * FINE, 3 * FINE], weight: 0.5 },
      { turn: counted(9, FINE), weight: 6.5 },
    ]);
  });

  it('is shared by the invocations of a workgroup', () => {
    const { oracle, model } = onBoth(
      `let shared: workgroup<mat2<f64>>;
declare const xs: storage<array<f64>, "read_write">;`,
      `shared[1] = vec2f64(3., 4. * ${FINE});
  shared[0][1] = 2.;
  workgroupBarrier();
  for (let k: u32 = 0; k < 4; k++) { xs[k] = shared[k / 2][k % 2]; }
  xs[4] = determinant(shared);`,
      { xs: [9, 9, 9, 9, 9] },
    );
    expect(model).toEqual(oracle);
    expect(model['xs']).toEqual([0, 2, 3, 4 * FINE, -6]);
  });
});
