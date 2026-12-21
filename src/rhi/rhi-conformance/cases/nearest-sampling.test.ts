import { describe, expect, it } from 'bun:test';
import { onCpu } from '../../../testing/rhi-case.js';
import { nearestSampling } from './nearest-sampling.js';

describe(nearestSampling.name, () => {
  it('is refused on the CPU backend for the reason it names', async () => {
    expect((await onCpu(nearestSampling)).skipped).toContain(nearestSampling.refusedOnCpu);
  });
});
