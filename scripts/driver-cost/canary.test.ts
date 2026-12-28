import { describe, expect, test } from 'bun:test';
import { CANARY_PAIRS, proveInstrument } from './canary.js';
import { jobKey } from './dedupe.js';
import type { Outcome } from './types.js';

const outcomes = (small: number, large: number) =>
  new Map<string, Outcome>(
    CANARY_PAIRS.flatMap(([stage, a, b]) =>
      [[a, small] as const, [b, large] as const].map(([job, instructions]): [string, Outcome] => [
        jobKey(job),
        { stats: { [stage]: { instructions, sgprs: 1, vgprs: 1 } } },
      ]),
    ),
  );

describe('proveInstrument', () => {
  test('passes when the larger shader measures larger', () => {
    expect(() => proveInstrument(outcomes(10, 200))).not.toThrow();
  });

  test('fails when the two measure the same', () => {
    expect(() => proveInstrument(outcomes(10, 10))).toThrow('blind');
  });
});
