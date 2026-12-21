// Verifies: Rule 5.1 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

function program(expression: string): string {
  return `"use typeshade";
export function f(x: u32, far: bool): f32 {
  return f32(${expression});
}`;
}

describe('integer-written arms take the integer type of an integer-only builtin (Rule 5.1)', () => {
  it.each([
    ['countOneBits', 'far ? 1 : 0'],
    ['countLeadingZeros', 'select(0, 1, far)'],
    ['countTrailingZeros', 'far ? 1 : 0'],
    ['reverseBits', 'far ? 1 : 0'],
    ['firstLeadingBit', 'far ? 1 : 0'],
    ['firstTrailingBit', 'select(0, 1, far)'],
  ])('takes %s(%s) as a bare literal is taken', (fn, arg) => {
    const both = bothTake(program(`${fn}(${arg})`));
    expect(both.result.wgsl).toContain(`${fn}(select(0, 1, far))`);
  });

  it('takes a negative arm as the bare -1 is taken', () => {
    const both = bothTake(program('countOneBits(far ? -1 : 0)'));
    expect(both.result.wgsl).toContain('countOneBits(select(0, -1, far))');
    bothTake(program('countOneBits(-1)'));
  });

  it('takes the value of extractBits', () => {
    const both = bothTake(program('extractBits(far ? 1 : 0, 1, 4)'));
    expect(both.result.wgsl).toContain('extractBits(select(0, 1, far), 1u, 4u)');
  });

  it('keeps the u32 of a typed arm', () => {
    const both = bothTake(program('countOneBits(far ? x : 1)'));
    expect(both.result.wgsl).toContain('countOneBits(select(1u, x, far))');
  });

  it('still refuses an arm written as a float', () => {
    bothRefuse(
      program('countOneBits(far ? 1. : 0.)'),
      'TS8036',
      'countOneBits takes an i32 or u32, or a vector of them; got f32.',
    );
  });

  it('leaves a float builtin float', () => {
    const both = bothTake(program('abs(far ? 1 : 0)'));
    expect(both.result.wgsl).toContain('abs(select(0.0, 1.0, far))');
  });
});
