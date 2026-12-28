import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { numericMismatch } from './numeric.js';
import { f32T, i32T, u32T } from '../../core/ir/index.js';

const loop = (counter: string, head: string): string => `"use typeshade";
const KU = u32(2);
const KF = f32(2);
const K = 2;
export function f(s: u32, t: i32, x: f32): f32 {
  let a = 0.;
  for (${counter}; ${head}) {
    a += 1.;
  }
  return a;
}
`;

describe('a for step of another scalar type than its counter', () => {
  it('is refused in both halves when the step is not a constant', () => {
    bothRefuse(
      loop('let i: i32 = 0', 'i < 4; i += s'),
      'TS8003',
      numericMismatch('+=', i32T, u32T),
    );
    bothRefuse(
      loop('let i: u32 = 0', 'i < 4; i += t'),
      'TS8003',
      numericMismatch('+=', u32T, i32T),
    );
    bothRefuse(
      loop('let i: f32 = 0.', 'i < 4.; i += s'),
      'TS8003',
      numericMismatch('+=', f32T, u32T),
    );
    bothRefuse(
      loop('let i: u32 = 0', 'i < 4; i *= t'),
      'TS8003',
      numericMismatch('*=', u32T, i32T),
    );
  });

  it('is taken in both halves when the step has the counter type', () => {
    bothTake(loop('let i: u32 = 0', 'i < 4; i += s'));
    bothTake(loop('let i: i32 = 0', 'i < 4; i += t'));
    bothTake(loop('let i: f32 = 0.', 'i < 4.; i += x'));
  });

  it('is refused in both halves when the step is a constant written with another integer type', () => {
    bothRefuse(
      loop('let i: i32 = 0', 'i < 4; i += u32(1)'),
      'TS8003',
      numericMismatch('+=', i32T, u32T),
    );
    bothRefuse(
      loop('let i: u32 = 0', 'i < 4; i += i32(1)'),
      'TS8003',
      numericMismatch('+=', u32T, i32T),
    );
    bothRefuse(
      loop('let i: i32 = 0', 'i < 4; i += KU'),
      'TS8003',
      numericMismatch('+=', i32T, u32T),
    );
  });

  it('is taken in both halves when the constant step is written with the counter type or as a number', () => {
    bothTake(loop('let i: u32 = 0', 'i < 4; i += u32(1)'));
    bothTake(loop('let i: i32 = 0', 'i < 4; i += i32(1)'));
    bothTake(loop('let i: i32 = 0', 'i < 4; i += 1'));
    bothTake(loop('let i: u32 = 0', 'i < 4; i += KU'));
  });

  it('is refused in both halves when the constant step is written as an f32 on an integer counter', () => {
    bothRefuse(
      loop('let i: i32 = 0', 'i < 4; i += f32(1)'),
      'TS8003',
      numericMismatch('+=', i32T, f32T),
    );
    bothRefuse(
      loop('let i: u32 = 0', 'i < 4; i += KF'),
      'TS8003',
      numericMismatch('+=', u32T, f32T),
    );
  });

  it('is taken in both halves when the step is a number of no fixed type', () => {
    bothTake(loop('let i: i32 = 0', 'i < 4; i += K'));
    bothTake(loop('let i: u32 = 0', 'i < 4; i += 2'));
    bothTake(loop('let i: f32 = 0.', 'i < 4.; i += f32(1)'));
  });
});

describe('a for step that is a double or no scalar (Rule 5.3)', () => {
  const program = (header: string): string => `"use typeshade";
class P { a: f32 = 0.; }
const KD: f64 = 1.;
export function f(
  r: f64, v: vec2, w: vec2f64, vi: vec2i, m: mat2, md: mat2<f64>, xs: array<i32, 2>, p: P,
): f32 {
  let a = 0.;
  for (${header}) { a += 1.; if (a > 9.) { break; } }
  return a;
}
`;
  const WHOLE =
    '— no implicit int/float conversion. Cast explicitly: f64(intVal) or i32(floatVal) / u32(floatVal).';
  const TO_VEC2I =
    'and vec2i. The result would be vec2i, which does not fit the i32 target; assign it to a vector, or reduce the vector to a scalar first.';

  it.each([
    ['i32', 'r', `and f64 ${WHOLE}`],
    ['i32', 'f64(1.)', `and f64 ${WHOLE}`],
    ['i32', 'KD', `and f64 ${WHOLE}`],
    ['i32', 'vi', TO_VEC2I],
    ['i32', 'w', 'and vec2f64. Types must match.'],
    ['i32', 'm', 'and mat2x2. Types must match.'],
    ['i32', 'xs', 'and array<i32, 2>. Types must match.'],
    ['i32', 'p', 'and P. Types must match.'],
    ['u32', 'r', `and f64 ${WHOLE}`],
    ['u32', 'md', 'and mat2x2<f64>. Types must match.'],
    [
      'u32',
      'v',
      'and vec2. A vector takes a scalar of its own element type. Cast the scalar: f32(x).',
    ],
    [
      'f32',
      'f64(1.)',
      'and f64. A double is not narrowed to an f32; convert the value with f32(x).',
    ],
  ])('of a counter that is an %s is refused in both halves: %s', (counter, step, why) => {
    bothRefuse(
      program(`let i: ${counter} = 0; i < 4; i += ${step}`),
      'TS8003',
      `Type mismatch: cannot += ${counter} ${why}`,
    );
  });

  it.each(['i += r', 'i += KD', 'i += f64(0.5)', 'i = i + f64(0.5)', 'i -= f64(-0.5)'])(
    'makes a counter with no written type a double: %s',
    (step) => {
      const halves = bothTake(program(`let i = 0; i < 4; ${step}`));
      expect(halves.hover('i = 0')).toContain('let i: f64');
      expect(halves.result.eval('f', [0.5])).toBe(step === 'i += KD' ? 4 : 8);
    },
  );
});
