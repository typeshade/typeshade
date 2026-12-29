import { describe, expect, test } from 'bun:test';
import { distinctJobs, jobKey } from './dedupe.js';
import type { Job } from './types.js';

const compute = (wgsl: string, entry = 'main'): Job => ({
  kind: 'compute',
  wgsl,
  entry,
});

describe('distinctJobs', () => {
  test('keeps one job for each distinct text and entry', () => {
    const jobs = distinctJobs([compute('a'), compute('a'), undefined, compute('b')]);
    expect([...jobs.values()]).toEqual([compute('a'), compute('b')]);
  });

  test('separates two entries of one text', () => {
    expect(jobKey(compute('a', 'x'))).not.toBe(jobKey(compute('a', 'y')));
  });
});
