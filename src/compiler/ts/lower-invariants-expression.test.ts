import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';

const program = (body: string): string => `"use typeshade";\n${body}\n`;
const f32 = Math.fround;

describe('a dynamic module load is one refusal', () => {
  const sentence =
    'A shader module is imported by an import declaration at the top of the file: import { name } from "./x".';
  it('import("./x") gives one TS8072 in both halves', () => {
    bothRefuse(
      program('export function f(): f32 { const m = import("./x"); return 1.; }'),
      'TS8072',
      sentence,
    );
  });
  it('require("./x") gives the same TS8072 in both halves', () => {
    bothRefuse(
      program('export function f(): f32 { const m = require("./x"); return 1.; }'),
      'TS8072',
      sentence,
    );
  });
});

describe('a constant f32 subtree rounds after each step', () => {
  const folded = (expr: string): number => {
    const { result } = bothTake(
      program(`const A: f32 = 1.1;
const B: f32 = 1.3;
const C: f32 = 2.01;
const K = f64(${expr});
export function k(): f64 { return K; }`),
    );
    const constant = result.module.consts.find((c) => c.name === 'K')!;
    const value = compileModule(result.module).fns['k']!() as number;
    expect(value).toBe(constant.cpuValue);
    return value;
  };
  it('(a * b) * c rounds the product before the second step', () => {
    expect(folded('(A * B) * C')).toBe(f32(f32(f32(1.1) * f32(1.3)) * f32(2.01)));
  });
  it('a * (b * c) rounds the inner product first', () => {
    expect(folded('A * (B * C)')).toBe(f32(f32(1.1) * f32(f32(1.3) * f32(2.01))));
  });
  it('the two groupings differ', () => {
    expect(folded('(A * B) * C')).not.toBe(folded('A * (B * C)'));
  });
});

describe('an unsigned right shift is refused with one sentence', () => {
  it('a >>> b', () => {
    bothRefuse(
      program('export function f(a: i32, b: i32): i32 { return a >>> b; }'),
      'TS8099',
      'Unsigned right shift >>> is not supported.',
    );
  });
  it('a >>>= b', () => {
    bothRefuse(
      program('export function f(a: i32, b: i32): i32 { let c = a; c >>>= b; return c; }'),
      'TS8099',
      'Unsigned right shift >>>= is not supported.',
    );
  });
});

describe('a compound update with a scalar and a wider target', () => {
  it('v += s on a vec3 broadcasts the scalar', () => {
    const { result } = bothTake(
      program('export function f(v: vec3, s: f32): vec3 { let w = v; w += s; return w; }'),
    );
    expect(result.wgsl).toContain('w += s;');
    expect(result.glsl?.fragment ?? '').toContain('w += s;');
    const fn = compileModule(result.module).fns['f'] as (v: unknown, s: number) => unknown;
    expect(fn([1, 2, 3], 2)).toEqual([3, 4, 5]);
  });
  it('x *= t on an f64 target is typed f64 and computes in double', () => {
    const { result } = bothTake(
      program('export function f(x: f64, t: f64): f64 { let y = x; y *= t; return y; }'),
    );
    const fn = compileModule(result.module).fns['f'] as (a: number, b: number) => number;
    expect(fn(1.1, 3)).toBe(1.1 * 3);
  });
});

describe('a vector built from a vector keeps the short-name message', () => {
  const sentence =
    'vec3<f32> takes scalar components; to build one from a vector, write the short name: vec3f(...).';
  it('vec3<f32>(v) is refused in both halves', () => {
    const halves = bothRefuse(
      program('export function f(v: vec3): vec3 { return vec3<f32>(v); }'),
      'TS8003',
      sentence,
    );
    expect(halves.compiler).toHaveLength(1);
  });
});

describe('select over vectors of emulated doubles', () => {
  it('a vec3b condition has no emulated-double form', () => {
    bothRefuse(
      program('export function f(a: vec3d, b: vec3d, m: vec3b): vec3d { return select(a, b, m); }'),
      'TS8003',
      'select with a vec3b condition has no emulated-double form; got vec3f64 arms. The fp64 pass picks a vector of doubles whole, by one bool — narrow the arms, select(vec3(a), vec3(b), m), or keep the doubles with min(a, b) or max(a, b) where the pick is a componentwise minimum or maximum.',
    );
  });
});
