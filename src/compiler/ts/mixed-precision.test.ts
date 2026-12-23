// Verifies: Rule 5.3 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const program = (body: string): string => `"use typeshade";
export function f(
  a: f64, x: f32, i: i32, b: bool,
  v: vec3, w: vec3f64, vi: vec3i, vb: vec3b, m: mat3, n: mat3<f64>,
): f32 { ${body} return 0.; }
`;

const WIDER = 'is not widened to a';
const VECTOR = `A vector of f32 ${WIDER} vector of doubles; convert it with vec3f64(x).`;
const MATRIX = `A matrix of f32 ${WIDER} matrix of doubles; convert it with mat3x3<f64>(x).`;
const NARROWER = 'of doubles is not narrowed to a';
const SINGLE_MATRIX = `A matrix ${NARROWER} matrix of f32; convert the value with mat3x3(x).`;
const SINGLE = 'A double is not narrowed to an f32; convert the value with f32(x).';
const DOUBLE = 'An f32 is not widened here; convert it with f64(x).';
const LANE = 'A vector takes a scalar of its own element type. Cast the scalar:';
const splat = (vector: string, by: string): string =>
  `A ${vector} combines with a scalar only through + - * / %; splat the scalar with ${by} to get a vector.`;
const SPLAT = splat('vector of doubles', 'vec3f64(f64(x))');
const SPLAT_SINGLE = splat('vector', 'vec3(f32(x))');
const MATRIX_LANE = 'A matrix takes a scalar of its own element type. Cast the scalar: f64(x).';
const MATRIX_VECTOR = 'A matrix of doubles takes a vector of doubles; convert it with vec3f64(x).';
const ELEMENT = 'Vectors must have the same element type';
const CAST = 'Types must match, or cast with f64()/i32()/u32().';
const TO_BOOL = 'Types must match, or cast with bool().';

describe('a refusal beside a double names a conversion that compiles', () => {
  it.each([
    ['const r = v * a;', '* vec3 and f64', VECTOR, 'const r = vec3f64(v) * a;'],
    ['const r = a - v;', '- f64 and vec3', VECTOR, 'const r = a - vec3f64(v);'],
    ['const r = n * v;', '* mat3x3<f64> and vec3', VECTOR, 'const r = n * vec3f64(v);'],
    ['const r = v * n;', '* vec3 and mat3x3<f64>', VECTOR, 'const r = vec3f64(v) * n;'],
    ['const r = m * a;', '* mat3x3 and f64', MATRIX, 'const r = mat3x3<f64>(m) * a;'],
    ['const r = a * m;', '* f64 and mat3x3', MATRIX, 'const r = a * mat3x3<f64>(m);'],
    ['const r = m * w;', '* mat3x3 and vec3f64', MATRIX, 'const r = mat3x3<f64>(m) * w;'],
    ['const r = n * m;', '* mat3x3<f64> and mat3x3', MATRIX, 'const r = n * mat3x3<f64>(m);'],
    ['const r = m + n;', '+ mat3x3 and mat3x3<f64>', MATRIX, 'const r = mat3x3<f64>(m) + n;'],
    ['let r = w; r *= m;', '*= vec3f64 and mat3x3', MATRIX, 'let r = w; r *= mat3x3<f64>(m);'],
    ['let r = n; r = m;', 'assign mat3x3 to mat3x3<f64>', MATRIX, 'let r = n; r = mat3x3<f64>(m);'],
    [
      'let r = m; r = n;',
      'assign mat3x3<f64> to mat3x3',
      SINGLE_MATRIX,
      'let r = m; r = mat3x3(n);',
    ],
    [
      'let r = m; r -= n;',
      '-= mat3x3 and mat3x3<f64>',
      SINGLE_MATRIX,
      'let r = m; r -= mat3x3(n);',
    ],
    ['let r = v; r *= n;', '*= vec3 and mat3x3<f64>', SINGLE_MATRIX, 'let r = v; r *= mat3x3(n);'],
    ['let r = m; r *= a;', '*= mat3x3 and f64', SINGLE, 'let r = m; r *= f32(a);'],
    ['let r = v; r += a;', '+= vec3 and f64', SINGLE, 'let r = v; r += f32(a);'],
    ['let r = x; r += a;', '+= f32 and f64', SINGLE, 'let r = x; r += f32(a);'],
    ['let r = x; r = a;', 'assign f64 to f32', SINGLE, 'let r = x; r = f32(a);'],
    ['const r: f32 = a;', 'let/const r f32 and f64', SINGLE, 'const r: f32 = f32(a);'],
    ['const r: f64 = x;', 'let/const r f64 and f32', DOUBLE, 'const r: f64 = f64(x);'],
    ['let r = a; r = x;', 'assign f32 to f64', DOUBLE, 'let r = a; r = f64(x);'],
    ['const r = w * i;', '* vec3f64 and i32', `${LANE} f64(x).`, 'const r = w * f64(i);'],
    ['const r = vi * a;', '* vec3i and f64', `${LANE} i32(x).`, 'const r = vi * i32(a);'],
    ['const r = w < i;', 'compare vec3f64 and i32', SPLAT, 'const r = w < vec3f64(f64(i));'],
    ['const r = v < a;', 'compare vec3 and f64', SPLAT_SINGLE, 'const r = v < vec3(f32(a));'],
    [
      'const r: vec3 = a;',
      'let/const r vec3 and f64',
      SPLAT_SINGLE,
      'const r: vec3 = vec3(f32(a));',
    ],
    ['const r = n * i;', '* mat3x3<f64> and i32', MATRIX_LANE, 'const r = n * f64(i);'],
    ['const r = i * n;', '* i32 and mat3x3<f64>', MATRIX_LANE, 'const r = f64(i) * n;'],
    ['let r = n; r *= i;', '*= mat3x3<f64> and i32', MATRIX_LANE, 'let r = n; r *= f64(i);'],
    ['const r = n * vi;', '* mat3x3<f64> and vec3i', MATRIX_VECTOR, 'const r = n * vec3f64(vi);'],
    ['const r = vi * n;', '* vec3i and mat3x3<f64>', MATRIX_VECTOR, 'const r = vec3f64(vi) * n;'],
    [
      'const r: vec3b = w;',
      'let/const r vec3b and vec3f64',
      `${ELEMENT}; convert the value with vec3b(x).`,
      'const r: vec3b = vec3b(w);',
    ],
    ['const r = a + b;', '+ f64 and bool', CAST, 'const r = a + f64(b);'],
    ['const r: bool = a;', 'let/const r bool and f64', TO_BOOL, 'const r: bool = bool(a);'],
    ['const r: bool = x;', 'let/const r bool and f32', TO_BOOL, 'const r: bool = bool(x);'],
    ['const r: bool = i;', 'let/const r bool and i32', TO_BOOL, 'const r: bool = bool(i);'],
  ])('`%s`', (written, types, why, fixed) => {
    bothRefuse(program(written), 'TS8003', `Type mismatch: cannot ${types}. ${why}`);
    expect(bothTake(program(fixed)).compiler).toEqual([]);
  });

  it.each([
    ['const r = m / a;', '/ mat3x3 and f64', 'Types must match.'],
    ['const r = n + a;', '+ mat3x3<f64> and f64', 'Types must match.'],
    ['const r = n / i;', '/ mat3x3<f64> and i32', 'Types must match.'],
    ['let r = vi; r *= n;', '*= vec3i and mat3x3<f64>', 'Types must match.'],
    ['const r: f64 = v;', 'let/const r f64 and vec3', 'Types must match.'],
    ['let r = a; r += v;', '+= f64 and vec3', 'Types must match.'],
    ['const r = vb * a;', '* vec3b and f64', 'Types must match.'],
    ['let r = vb; r += w;', '+= vec3b and vec3f64', `${ELEMENT}.`],
    ['let r = b; r += a;', '+= bool and f64', 'Types must match.'],
    ['const r = m & n;', 'bitwise mat3x3 and mat3x3<f64>', 'Types must match.'],
    ['const r = n | m;', 'bitwise mat3x3<f64> and mat3x3', 'Types must match.'],
  ])('`%s` names none', (written, types, why) => {
    const sentence = `Type mismatch: cannot ${types}. ${why}`;
    expect(bothRefuse(program(written), 'TS8003', sentence).compiler).toHaveLength(1);
  });
});
