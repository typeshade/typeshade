import { describe, expect, it } from 'bun:test';
import { fp64Lower } from '../passes/fp64-lower.js';
import { emulatedRun } from '../testing/f64-forms/parity.js';
import * as ir from './index.js';
import {
  atan2,
  clamp,
  cross,
  f64T,
  fma,
  fn,
  max,
  min,
  mix,
  mod,
  module,
  pow,
  smoothstep,
  step,
  toF64,
  typeKey,
  vec3f64T,
  type Node,
  type ReadonlyNode,
} from './index.js';

const {
  abs,
  acos,
  acosh,
  asin,
  asinh,
  atan,
  atanh,
  ceil,
  cos,
  cosh,
  degrees,
  dpdx,
  dpdy,
  exp,
  exp2,
  floor,
  fract,
  fwidth,
  inverseSqrt,
  log,
  log2,
  radians,
  round,
  saturate,
  sign,
  sin,
  sinh,
  sqrt,
  tan,
  tanh,
  trunc,
} = ir;

type Scalar = ReadonlyNode<'f64'>;
type Vector = ReadonlyNode<'vec3<f64>'>;
type OfOne = { (x: Scalar): Node<'f64'>; (x: Vector): Node<'vec3<f64>'> };

const UNARY: Readonly<Record<string, OfOne>> = {
  abs,
  acos,
  acosh,
  asin,
  asinh,
  atan,
  atanh,
  ceil,
  cos,
  cosh,
  degrees,
  dpdx,
  dpdy,
  exp,
  exp2,
  floor,
  fract,
  fwidth,
  inverseSqrt,
  log,
  log2,
  radians,
  round,
  saturate,
  sign,
  sin,
  sinh,
  sqrt,
  tan,
  tanh,
  trunc,
};

const OF_SEVERAL: Record<
  string,
  readonly [(a: Scalar, b: Scalar) => Node<'f64'>, (a: Vector, b: Vector) => Node<'vec3<f64>'>]
> = {
  atan2: [(a, b) => atan2(a, b), (a, b) => atan2(a, b)],
  clamp: [(a, b) => clamp(a, b, a), (a, b) => clamp(a, b, a)],
  fma: [(a, b) => fma(a, b, a), (a, b) => fma(a, b, a)],
  max: [(a, b) => max(a, b), (a, b) => max(a, b)],
  min: [(a, b) => min(a, b), (a, b) => min(a, b)],
  mix: [(a, b) => mix(a, b, a), (a, b) => mix(a, b, a.x)],
  mod: [(a, b) => mod(a, b), (a, b) => mod(a, b)],
  pow: [(a, b) => pow(a, b), (a, b) => pow(a, b)],
  smoothstep: [(a, b) => smoothstep(a, b, a), (a, b) => smoothstep(a, b, a)],
  step: [(a, b) => step(a, b), (a, b) => step(a, b)],
};

describe('a math function of the builder on an f64', () => {
  it.each(Object.entries(UNARY))(
    '%s takes a scalar and a vector, and the pass lowers both',
    (_name, of) => {
      const scalar = fn('scalar', { a: f64T }, ({ a }) => of(a));
      const vector = fn('vector', { a: vec3f64T }, ({ a }) => of(a));
      expect([scalar, vector].map((f) => typeKey(f.decl.ret))).toEqual(['f64', 'vec3<f64>']);
      expect(() => fp64Lower(module({ funcs: [scalar, vector] }))).not.toThrow();
    },
  );

  it.each(Object.entries(OF_SEVERAL))(
    '%s takes scalars and vectors, and the pass lowers both',
    (_name, [ofScalars, ofVectors]) => {
      const scalar = fn('scalar', { a: f64T, b: f64T }, ({ a, b }) => ofScalars(a, b));
      const vector = fn('vector', { a: vec3f64T, b: vec3f64T }, ({ a, b }) => ofVectors(a, b));
      expect([scalar, vector].map((f) => typeKey(f.decl.ret))).toEqual(['f64', 'vec3<f64>']);
      expect(() => fp64Lower(module({ funcs: [scalar, vector] }))).not.toThrow();
    },
  );

  it('cross takes two vectors of doubles', () => {
    const m = module({ funcs: [fn('k', { a: vec3f64T, b: vec3f64T }, ({ a, b }) => cross(a, b))] });
    expect(emulatedRun(m, 'float')('k', [1, 2, 3], [4, 5, 6])).toEqual([-3, 6, -3]);
  });
});

describe('a number beside an f64 in a function of the builder', () => {
  const x = 0.7;
  const forms: readonly (readonly [string, (a: Scalar) => Node<'f64'>, number])[] = [
    ['atan2(0.1, x)', (a) => atan2(0.1, a), Math.atan2(0.1, x)],
    ['clamp(x, 0.1, 0.3)', (a) => clamp(a, 0.1, 0.3), 0.3],
    ['fma(x, 0.1, 0.3)', (a) => fma(a, 0.1, 0.3), x * 0.1 + 0.3],
    ['max(x, 0.9)', (a) => max(a, 0.9), 0.9],
    ['min(x, 0.1)', (a) => min(a, 0.1), 0.1],
    ['mix(x, 0.3, 0.1)', (a) => mix(a, 0.3, 0.1), x + (0.3 - x) * 0.1],
    ['mix(0.3, x, 0.1)', (a) => mix(0.3, a, 0.1), 0.3 + (x - 0.3) * 0.1],
    ['mix(0.3, 0.1, x)', (a) => mix(0.3, 0.1, a), 0.3 + (0.1 - 0.3) * x],
    ['mod(x, 0.3)', (a) => mod(a, 0.3), x % 0.3],
    ['pow(x, 0.1)', (a) => pow(a, 0.1), x ** 0.1],
    ['pow(0.1, x)', (a) => pow(0.1, a), 0.1 ** x],
    ['smoothstep(0.1, 0.9, x)', (a) => smoothstep(0.1, 0.9, a), smooth((x - 0.1) / (0.9 - 0.1))],
    ['step(x, 0.7)', (a) => step(0.7, a), 1],
  ];
  function smooth(t: number): number {
    return t * t * (3 - 2 * t);
  }

  it.each(forms)('%s keeps the double', (_text, of, expected) => {
    const run = emulatedRun(module({ funcs: [fn('k', { a: f64T }, ({ a }) => of(a))] }), 'float');
    expect(Math.abs(run('k', x)[0]! - expected)).toBeLessThan(2 ** -43);
  });
});

describe('a cast to f64 in the builder', () => {
  it('keeps every digit of an integer', () => {
    const m = module({
      funcs: [
        fn('signed', { i: ir.i32T }, ({ i }) => toF64(i)),
        fn('unsigned', { u: ir.u32T }, ({ u }) => u.f64()),
      ],
    });
    const run = emulatedRun(m, 'integer');
    expect([run('signed', -2147483647), run('unsigned', 4294967295)]).toEqual([
      [-2147483647],
      [4294967295],
    ]);
  });
});
