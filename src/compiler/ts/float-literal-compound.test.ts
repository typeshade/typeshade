import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const body = (statements: string, extra = ''): string =>
  `"use typeshade";\n${extra}export function f(): i32 {\n${statements}\n}\n`;

const mismatch = (operator: string, target: string): string =>
  `Type mismatch: cannot ${operator} ${target} and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).`;

describe('Rule 5.5: a float-written whole literal takes an integer type in a declaration only', () => {
  it('keeps the carve-out in a declaration', () => {
    bothTake(body('let j: i32 = 1.; return j;'));
    bothTake(body('let s: i32 = 0; for (let i: i32 = 0.; i < 4; i++) { s += 1; } return s;'));
  });

  it.each([
    ['+=', 'i32', 'let j: i32 = 0; j += 1.; return j;'],
    ['-=', 'i32', 'let j: i32 = 0; j -= 1.; return j;'],
    ['*=', 'i32', 'let j: i32 = 1; j *= 2.; return j;'],
    ['/=', 'i32', 'let j: i32 = 4; j /= 2.; return j;'],
    ['%=', 'i32', 'let j: i32 = 4; j %= 3.; return j;'],
    ['+=', 'u32', 'let j: u32 = 0; j += 1.; return i32(j);'],
    ['+=', 'i32', 'let j: i32 = 0; j += -1.; return j;'],
    ['+=', 'i32', 'let j: i32 = 0; j += (1.); return j;'],
  ])('refuses %s of a float-written literal on %s', (operator, target, statements) => {
    bothRefuse(body(statements), 'TS8003', mismatch(operator, target));
  });

  it('refuses a compound assignment to a field, an array element and a vector component', () => {
    bothRefuse(
      body('const s: S = { a: 0 }; s.a += 1.; return s.a;', 'type S = { a: i32 };\n'),
      'TS8003',
      mismatch('+=', 'i32'),
    );
    bothRefuse(
      body('const a: array<i32, 2> = [1, 2]; a[0] += 1.; return a[0];'),
      'TS8003',
      mismatch('+=', 'i32'),
    );
    bothRefuse(
      body('let v = vec2i(1, 2); v.x += 1.; return v.x;'),
      'TS8003',
      mismatch('+=', 'i32'),
    );
  });

  it.each([
    ['|=', 'i32', 'let j: i32 = 1; j |= 1.; return j;'],
    ['&=', 'i32', 'let j: i32 = 1; j &= 1.; return j;'],
    ['^=', 'i32', 'let j: i32 = 1; j ^= -1.; return j;'],
    ['|=', 'u32', 'let j: u32 = 1; j |= 1.; return i32(j);'],
  ])('refuses %s of a float-written literal on %s', (operator, target, statements) => {
    bothRefuse(body(statements), 'TS8003', mismatch(operator, target));
  });

  it.each([
    ['<<=', 'let j: i32 = 1; j <<= 1.; return j;'],
    ['>>=', 'let j: i32 = 8; j >>= 1.; return j;'],
    ['<<=', 'let j: u32 = 1; j <<= 1.; return i32(j);'],
  ])('refuses %s with a float-written shift amount', (operator, statements) => {
    bothRefuse(
      body(statements),
      'TS8003',
      `Bitwise "${operator}" needs an i32 or u32 shift amount, got f32.`,
    );
  });

  it('refuses a float-written step of a for header', () => {
    bothRefuse(
      body('let s: i32 = 0; for (let i: i32 = 0; i < 4; i += 1.) { s += 1; } return s;'),
      'TS8003',
      mismatch('+=', 'i32'),
    );
    bothRefuse(
      body('let s: i32 = 0; for (let i: i32 = 4; i > 0; i -= 1.) { s += 1; } return s;'),
      'TS8003',
      mismatch('-=', 'i32'),
    );
  });

  it('keeps the other positions refused', () => {
    const refused = [
      body('let j: i32 = 0; j = 1.; return j;'),
      body('return 1.;'),
      body('let j: i32 = 0; j = j + 1.; return j;'),
    ];
    for (const source of refused) expect(() => bothTake(source)).toThrow();
  });

  it('takes an integer-written step and operand', () => {
    bothTake(body('let j: i32 = 0; j += 1; j *= 2; j <<= 1; j |= 3; return j;'));
    bothTake(body('let s: i32 = 0; for (let i: i32 = 0; i < 4; i += 1) { s += 1; } return s;'));
    bothTake(body('let j: f32 = 0.; j += 1.; return i32(j);'));
  });
});
