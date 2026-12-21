import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../testing/both-halves.js';

const divide = (dividend: string): string => `"use typeshade";
export function t(vi: u32): u32 {
  const k = 4;
  let a = ${dividend} / ((vi == 2) ? u32(7) : k);
  return u32(a);
}
`;

describe('a "?:" with one typed arm is no form that a wrap cannot decide (E2 of 2026-11-13)', () => {
  it('offers the wrap around the other operand, and the wrapped source chooses the division', () => {
    const refused = bothHalves(divide('(-(5|0))'));
    const offer = 'Write i32(…), u32(…) or f32(…) around "-(5|0)" to choose the division.';
    expect(refused.compiler).toHaveLength(1);
    expect(refused.compiler[0]).toContain('does not say which division it is');
    expect(refused.compiler[0]!.endsWith(offer)).toBe(true);
    expect(refused.editor).toEqual(refused.compiler);

    const wrapped = bothTake(divide('u32(-(5|0))'));
    expect(wrapped.compiler).toEqual([]);
    expect(wrapped.editor).toEqual([]);
  });
});
