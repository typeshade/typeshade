// Verifies: Rule 5.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import type { Expr } from '../../../core/ir/nodes.js';
import { f32T } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { typedFloatLit } from '../typed-float-lit.js';
import { oneNumber } from './float-exact.js';

const none = { resolveIr: () => undefined, resolve: () => undefined } as unknown as LoweringScope;
const lit = (value: number): Expr => ({ op: 'lit', type: f32T, value });
const call = (fn: string, args: Expr[]): Expr => ({ op: 'call', type: f32T, fn, args });

const ofWritten = (fn: string, ...xs: number[]) => oneNumber(call(fn, xs.map(lit)), none);
const ofConverted = (fn: string, ...xs: number[]) =>
  oneNumber(call(fn, [typedFloatLit(lit(xs[0]!)), ...xs.slice(1).map(lit)]), none);

describe('the one number of a call outside the domain of the builtin', () => {
  it.each<[string, ...number[]]>([
    ['pow', -2, 2],
    ['pow', 0, 0],
    ['smoothstep', 1, 1, 0.5],
    ['acos', 2],
  ])('%s has none when an operand is a converted value', (fn, ...xs) => {
    expect(ofConverted(fn, ...xs)).toBeUndefined();
  });

  it('is that of TypeScript when each operand is a written number', () => {
    expect(ofWritten('pow', -2, 2)).toEqual({ held: 4, written: 4 });
    expect(ofWritten('pow', 0, 0)).toEqual({ held: 1, written: 1 });
  });
});

describe('the one number of a call inside the domain', () => {
  it('rounds a converted operand first, and takes the double of a written one', () => {
    const third = Math.fround(0.1) / 3;
    const quotient = (a: Expr): Expr => ({ op: 'binop', type: f32T, bop: '/', a, b: lit(3) });
    expect(oneNumber(quotient(typedFloatLit(lit(0.1))), none)!.held).toBe(Math.fround(third));
    expect(oneNumber(quotient(lit(0.1)), none)).toEqual({
      held: Math.fround(0.1 / 3),
      written: 0.1 / 3,
    });
  });

  it('is the same for both where the double is the f32', () => {
    expect(ofConverted('sqrt', 4)).toEqual({ held: 2, written: 2 });
    expect(ofWritten('sqrt', 4)).toEqual({ held: 2, written: 2 });
  });
});
