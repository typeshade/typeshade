// Verifies: Rule 7.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import type { CmpOp } from '../../../core/ir/nodes.js';
import { cmpHolds } from './counted-for.js';
import { F32, F64, floatWalk, type FloatFormat, type FloatStall } from './float-walk.js';

const OPS: readonly CmpOp[] = ['<', '<=', '>', '>=', '==', '!='];
const STEP_LIMIT = 40_000;

const floatStall = (...header: Parameters<typeof floatWalk>): FloatStall | undefined => {
  const walk = floatWalk(...header);
  return typeof walk === 'number' ? undefined : walk;
};

function stepped(
  start: number,
  cop: CmpOp,
  bound: number,
  by: number,
  format: FloatFormat,
): FloatStall | number | 'too long' {
  let value = start;
  for (let n = 0; n < STEP_LIMIT; n++) {
    if (!cmpHolds(cop, value, bound)) return n;
    const next = format.round(value + by);
    if (next === value) return { at: value };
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

describe('floatWalk counts the trips of a float counter, or finds where it stops', () => {
  it.each([
    ['f32', F32, 24],
    ['f64', F64, 53],
  ] as const)('agrees with an %s counter stepped one trip at a time', (_, format, digits) => {
    const random = seeded(1242);
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)]!;
    const seen = { stuck: 0, ended: 0 };
    for (let n = 0; n < 4000; n++) {
      const by =
        format.round(pick([1, 3, 0.1, 1.5, random()]) * 2 ** pick([-9, 0, 7])) * pick([1, -1]);
      const near = 2 ** (digits + pick([-2, -1, 0, 1])) + Math.round(random() * 2000 - 1000);
      const start = format.round(near * Math.abs(by) * pick([1, -1]));
      const bound = format.round(start + by * Math.floor(random() * 3000 - 500));
      const cop = pick(OPS);
      const want = stepped(start, cop, bound, by, format);
      if (want === 'too long') continue;
      seen[typeof want === 'number' ? 'ended' : 'stuck']++;
      const walk = floatWalk(start, cop, bound, { op: 'add', by }, format);
      expect({ start, cop, bound, by, walk }).toEqual({ start, cop, bound, by, walk: want });
    }
    expect(seen.stuck).toBeGreaterThan(100);
    expect(seen.ended).toBeGreaterThan(1000);
  });

  it('walks a long range without a step for each trip', () => {
    expect(floatStall(0, '<', 1e300, { op: 'add', by: 1 }, F64)).toEqual({ at: 2 ** 53 });
    expect(floatStall(0, '<', 2 ** 53, { op: 'add', by: 1 }, F64)).toBeUndefined();
    expect(floatStall(0, '<', 3e38, { op: 'add', by: 1 }, F32)).toEqual({ at: 2 ** 24 });
    expect(floatStall(-(2 ** 24), '<', 2 ** 24, { op: 'add', by: 1 }, F32)).toBeUndefined();
    expect(floatStall(0, '!=', 2 ** 23 + 1, { op: 'add', by: 1 }, F32)).toBeUndefined();
  });

  it('leaves a factor that shrinks into the subnormals undecided, and finds one that reaches 0', () => {
    expect(floatStall(1, '>', 0, { op: 'mul', by: 0.75 }, F32)).toBeUndefined();
    expect(floatStall(1, '>', 0, { op: 'div', by: 2 }, F32)).toBeUndefined();
    expect(floatStall(0, '<', 1e-40, { op: 'mul', by: 2 }, F32)).toBeUndefined();
    expect(floatStall(1, '>', -1e-40, { op: 'mul', by: 0.5 }, F32)).toBeUndefined();
    expect(floatStall(1e-40, '!=', 0, { op: 'mul', by: -1 }, F32)).toBeUndefined();
    expect(floatStall(1, '>=', 0, { op: 'mul', by: 0.5 }, F32)).toEqual({ at: 0 });
  });

  it('agrees with a counter multiplied or divided one trip at a time', () => {
    const random = seeded(7);
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)]!;
    const seen = { stuck: 0, ended: 0 };
    for (let n = 0; n < 2000; n++) {
      const op = pick(['mul', 'div'] as const);
      const by = Math.fround(pick([2, 3, 0.5, 1, 0, -1, -2, 1 + random()]));
      const start = Math.fround(pick([1, 3, -5, 0, random() * 100]));
      const bound = Math.fround(pick([0, 1, 1000, -1000, random() * 100]));
      const cop = pick(OPS);
      let value = start;
      let ends = false;
      for (let trip = 0; trip < 2000 && !ends; trip++) {
        ends = !cmpHolds(cop, value, bound);
        value = Math.fround(op === 'mul' ? value * by : value / by);
      }
      if (Number.isNaN(value)) continue;
      seen[ends ? 'ended' : 'stuck']++;
      const stall = floatStall(start, cop, bound, { op, by }, F32);
      expect({ op, by, start, cop, bound, stuck: stall !== undefined && ends }).toEqual({
        ...{ op, by, start, cop, bound },
        stuck: false,
      });
      if (!ends && by === -1 && start !== 0) expect(stall?.back).toBe(-stall!.at);
    }
    expect(seen.stuck).toBeGreaterThan(100);
    expect(seen.ended).toBeGreaterThan(500);
  });
});
