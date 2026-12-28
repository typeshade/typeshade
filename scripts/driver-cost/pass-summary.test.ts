import { describe, expect, test } from 'bun:test';
import { summarizePass } from './pass-summary.js';
import type { Entry } from './types.js';

const entry = (id: string, instructions: number): Entry => ({
  id,
  source: 's',
  stats: { instructions, sgprs: 1, vgprs: 1 },
});

describe('summarizePass', () => {
  test('counts what the pass lowers and raises against the emit without it', () => {
    const summary = summarizePass(
      [entry('a', 10), entry('b', 30), entry('c', 5), entry('d', 1)],
      [entry('a', 50), entry('b', 20), entry('c', 5), { id: 'd', source: 's', error: 'x' }],
      new Set(['a', 'b', 'd']),
    );
    expect(summary).toEqual({
      changed: 3,
      lowers: 1,
      raises: 1,
      net: -30,
      wins: [{ id: 'a', delta: -40 }],
      losses: [{ id: 'b', delta: 10 }],
      failed: ['d'],
    });
  });
});
