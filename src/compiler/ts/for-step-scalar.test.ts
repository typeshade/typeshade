import { describe, it } from 'bun:test';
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
