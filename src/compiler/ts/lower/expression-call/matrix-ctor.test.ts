import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const program = (body: string): string => `"use typeshade";\n${body}\n`;

describe('a matrix constructor with a type argument', () => {
  it('takes mat2x2<f32> and truncates or narrows a matrix of doubles', () => {
    const { result } = bothTake(
      program(`export function a(x: f32): mat2x2<f32> { return mat2x2<f32>(x, 0, 0, x) }
export function b(m: mat3<f64>): mat2<f64> { return mat2<f64>(m) }
export function c(m: mat3<f64>): mat2 { return mat2(m) }
export function d(m: mat3): mat2<f64> { return mat2x2<f64>(m) }`),
    );
    expect(result.wgsl).toContain('mat2x2<f32>(x, 0.0, 0.0, x)');
  });

  it('refuses a non-square matrix of doubles as the type does', () => {
    bothRefuse(
      program(`export function k(): f32 { const m = mat2x3<f64>(); return 0. }`),
      'TS8027',
      'mat2x3<f64> has no emulated-double form: the fp64 pass carries a square matrix of ' +
        'doubles only (mat2, mat3, mat4). Declare it mat2x3 and narrow, or use a square shape.',
    );
  });

  it('refuses an f32 component beside doubles with the remedy', () => {
    bothRefuse(
      program(`export function k(a: f64, x: f32): mat2<f64> { return mat2<f64>(a, x, a, a) }`),
      'TS8003',
      'mat2x2<f64> takes f64 components; argument 2 is f32. Widen it first, f64(x).',
    );
  });
});
