import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModuleJs } from '../../cpu-codegen.js';
import { splitF64 } from '../../fp64/df64-lib/split.js';
import { callsIn } from '../../testing/f64-forms/library.js';
import { fp64Lower, type Fp64Flavor } from '../fp64-lower.js';

const FLAVORS = ['float', 'integer'] as const;

const ON_DOUBLES = {
  '<': (a: number, b: number) => a < b,
  '<=': (a: number, b: number) => a <= b,
  '>': (a: number, b: number) => a > b,
  '>=': (a: number, b: number) => a >= b,
  '===': (a: number, b: number) => a === b,
  '!==': (a: number, b: number) => a !== b,
} as const;
const OPERATORS = Object.keys(ON_DOUBLES) as readonly (keyof typeof ON_DOUBLES)[];

const TINY = 2 ** -126;
const SIGNS = [0, -0, TINY, -TINY, 1 + 2 ** -40, -1 - 2 ** -40, 2 ** 120, Infinity, -Infinity, NaN];

function lowered(body: string, flavor: Fp64Flavor) {
  const { module } = bothTake(`"use typeshade";
export function k(a: f64, v: vec3f64): bool {
  return ${body};
}
`).result;
  const m = fp64Lower(module, { flavor });
  const run = compileModuleJs(m, { precision: 'f32' }).fns.k!;
  const lanes = (xs: readonly number[]) => {
    const words = xs.map(splitF64);
    return { hi: words.map(([hi]) => hi), lo: words.map(([, lo]) => lo) };
  };
  return {
    helpers: callsIn(m.funcs.find((f) => f.name === 'k')!).filter((name) => /^df64_/.test(name)),
    of: (a: number, v: readonly number[] = [0, 0, 0]) => run([...splitF64(a)], lanes(v)),
  };
}

describe.each(FLAVORS)('a comparison of doubles on the %s flavour (Rule 4.4)', (flavor) => {
  it.each(OPERATORS)('reads the first word alone beside zero: %s', (op) => {
    const compares = ON_DOUBLES[op];
    const [left, right] = [lowered(`a ${op} 0.`, flavor), lowered(`-0. ${op} a`, flavor)];
    const lanes = lowered(`all(v ${op} vec3f64(0.))`, flavor);
    expect([left, right, lanes].flatMap(({ helpers }) => helpers)).toEqual([]);
    for (const a of SIGNS) {
      expect([a, left.of(a), right.of(a)]).toEqual([a, compares(a, 0), compares(0, a)]);
      expect([a, lanes.of(0, [a, a, a])]).toEqual([a, compares(a, 0)]);
    }
  });

  it.each(OPERATORS)('reads both words beside another number: %s', (op) => {
    const beside = lowered(`a ${op} 1.`, flavor);
    expect(beside.helpers).toHaveLength(1);
    for (const a of [1 - 2 ** -40, 1, 1 + 2 ** -40])
      expect([a, beside.of(a)]).toEqual([a, ON_DOUBLES[op](a, 1)]);
  });
});
