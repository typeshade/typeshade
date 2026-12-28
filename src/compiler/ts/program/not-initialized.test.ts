import { describe, expect, it } from 'bun:test';
import {
  againAfterRestart,
  CompilerNotInitialized,
  unlessNotInitialized,
  type CompilerStop,
} from './not-initialized.js';

function stoppingAlways(stop: CompilerStop) {
  let runs = 0;
  return {
    use: (): string => {
      runs++;
      throw new CompilerNotInitialized(stop);
    },
    runs: () => runs,
  };
}

const RUNS: readonly (readonly [CompilerStop, number])[] = [
  ['failed-once', 2],
  ['too-deep', 1],
  ['not-initialized', 1],
  ['no-build', 1],
  ['restarting', 1],
  ['stopped', 1],
];

describe('a request that a stopped compiler ends', () => {
  it.each(RUNS)('of the kind %s runs %d time(s) and is then refused', (stop, count) => {
    const refused = stoppingAlways(stop);
    expect(unlessNotInitialized(refused.use, (error) => error.message)).toBe(
      new CompilerNotInitialized(stop).message,
    );
    expect(refused.runs()).toBe(count);
    const thrown = stoppingAlways(stop);
    expect(() => againAfterRestart(thrown.use)).toThrow(CompilerNotInitialized);
    expect(thrown.runs()).toBe(count);
  });

  it('gives the result of the second run', () => {
    let runs = 0;
    const use = (): number => {
      if (++runs === 1) throw new CompilerNotInitialized('failed-once');
      return runs;
    };
    expect(unlessNotInitialized(use, () => 0)).toBe(2);
  });

  it('runs a request that fails with another error once', () => {
    let runs = 0;
    const use = (): never => {
      runs++;
      throw new Error('the caller failed');
    };
    expect(() => unlessNotInitialized(use, () => undefined)).toThrow('the caller failed');
    expect(runs).toBe(1);
  });
});
