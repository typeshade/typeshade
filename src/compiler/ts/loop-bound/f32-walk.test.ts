// Verifies: Rule 7.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import type { CmpOp } from '../../../core/ir/nodes.js';
import { cmpHolds } from './counted-for.js';
import { f32StuckAt } from './f32-walk.js';

const OPS: readonly CmpOp[] = ['<', '<=', '>', '>=', '==', '!='];
const STEP_LIMIT = 40_000;

function stepped(
  start: number,
  cop: CmpOp,
  bound: number,
  by: number,
): number | undefined | 'too long' {
  let value = start;
  for (let n = 0; n < STEP_LIMIT; n++) {
    if (!cmpHolds(cop, value, bound)) return undefined;
    const next = Math.fround(value + by);
    if (next === value) return value;
    value = next;
  }
  return 'too long';
}

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

describe('f32StuckAt finds where an f32 counter stops', () => {
  it('agrees with a counter stepped one trip at a time', () => {
    const random = seeded(1242);
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)]!;
    const seen = { stuck: 0, ended: 0 };
    for (let n = 0; n < 4000; n++) {
      const by =
        Math.fround(pick([1, 3, 0.1, 1.5, random()]) * 2 ** pick([-9, 0, 7])) * pick([1, -1]);
      const near = pick([2 ** 22, 2 ** 23, 2 ** 24, 2 ** 25]) + Math.round(random() * 2000 - 1000);
      const start = Math.fround(near * Math.abs(by) * pick([1, -1]));
      const bound = Math.fround(start + by * Math.floor(random() * 3000 - 500));
      const cop = pick(OPS);
      const want = stepped(start, cop, bound, by);
      if (want === 'too long') continue;
      seen[want === undefined ? 'ended' : 'stuck']++;
      const got = f32StuckAt(start, cop, bound, { op: 'add', by });
      expect({ start, cop, bound, by, stuck: got }).toEqual({ start, cop, bound, by, stuck: want });
    }
    expect(seen.stuck).toBeGreaterThan(100);
    expect(seen.ended).toBeGreaterThan(1000);
  });

  it('walks a long range without a step for each trip', () => {
    expect(f32StuckAt(0, '<', 3e38, { op: 'add', by: 1 })).toBe(2 ** 24);
    expect(f32StuckAt(-(2 ** 24), '<', 2 ** 24, { op: 'add', by: 1 })).toBeUndefined();
    expect(f32StuckAt(0, '!=', 2 ** 23 + 1, { op: 'add', by: 1 })).toBeUndefined();
  });

  it('leaves a factor that shrinks into the subnormals undecided, and finds one that reaches 0', () => {
    expect(f32StuckAt(1, '>', 0, { op: 'mul', by: 0.75 })).toBeUndefined();
    expect(f32StuckAt(1, '>', 0, { op: 'div', by: 2 })).toBeUndefined();
    expect(f32StuckAt(1, '>=', 0, { op: 'mul', by: 0.5 })).toBe(0);
  });
});
