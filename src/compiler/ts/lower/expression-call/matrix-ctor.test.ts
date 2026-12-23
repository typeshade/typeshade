import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const program = (body: string): string => `"use typeshade";\n${body}\n`;

describe('a matrix constructor with a type argument', () => {
  it('takes mat2x2<f32> and truncates or narrows a matrix of doubles', () => {
    const { result } = bothTake(
      program(`export function a(x: f32): mat2x2<f32> { return mat2x2<f32>(x, 0, 0, x) }
export function b(m: mat3<f64>): mat2<f64> { return mat2<f64>(m) }
export function c(m: mat3<f64>): mat2 { return mat2(m) }
export function d(m: mat3): mat2<f64> { return mat2x2<f64>(m) }`),
    );
    expect(result.wgsl).toContain('mat2x2<f32>(vec2<f32>(x, 0.0), vec2<f32>(0.0, x))');
    expect(result.eval('b', [[1, 2, 3, 4, 5, 6, 7, 8, 9]])).toEqual([1, 2, 4, 5]);
  });

  it('takes the type argument f32 with columns, with a matrix and with nothing', () => {
    const { result } = bothTake(
      program(`export function f(v: vec2, m: mat4): f32 {
  return mat2x2<f32>(v, v)[1].y + mat3<f32>(m)[2].z + mat4x4<f32>()[0].x;
}`),
    );
    const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 5, 0, 0, 0, 0, 1];
    expect(result.eval('f', [[2, 3], m])).toBe(8);
  });

  it.each([
    ['mat4x4', 'i32'],
    ['mat3', 'u32'],
  ])('refuses %s<%s>, which the type refuses too', (name, elem) => {
    bothRefuse(
      program(`export function k(): f32 { const m = ${name}<${elem}>(); return 0. }`),
      'TS8002',
      `${name} is floating-point only (${name}<f32>). WGSL gives matCxR<T> only f32, f16 and ` +
        `AbstractFloat (wgsl.txt:4621), and GLSL ES 3.00 has no integer matrix either.`,
    );
  });

  it('refuses a non-square matrix of doubles as the type does', () => {
    const { compiler, editor } = bothHalves(
      program(`export function k(): f32 { const m = mat2x3<f64>(); return 0. }`),
    );
    const refusal =
      'typeshade TS8027: mat2x3<f64> is not supported yet: a matrix of doubles is square (mat2<f64>, ' +
      'mat3<f64> or mat4<f64>). Declare it mat2x3 and narrow, or use a square shape.';
    expect(compiler).toEqual([refusal]);
    expect(editor).toEqual([refusal, 'typescript 2558: Expected 0 type arguments, but got 1.']);
  });

  it('refuses an f32 component beside doubles with the remedy', () => {
    bothRefuse(
      program(`export function k(a: f64, x: f32): mat2<f64> { return mat2<f64>(a, x, a, a) }`),
      'TS8003',
      'mat2x2<f64> takes f64 components; argument 2 is f32. Widen it first, f64(x).',
    );
  });
});
