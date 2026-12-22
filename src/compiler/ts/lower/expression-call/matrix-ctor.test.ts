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

  it('refuses a non-square matrix of doubles as the type does', () => {
    const { compiler, editor } = bothHalves(
      program(`export function k(): f32 { const m = mat2x3<f64>(); return 0. }`),
    );
    const refusal =
      'typeshade TS8027: mat2x3<f64> has no emulated-double form: the fp64 pass carries a square ' +
      'matrix of doubles only (mat2, mat3, mat4). Declare it mat2x3 and narrow, or use a square shape.';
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
