import { describe, expect, it } from 'bun:test';
import { onCpu } from '../../../testing/rhi-case.js';
import { depthBiasClamp } from './depth-bias-clamp.js';

describe(depthBiasClamp.name, () => {
  it('is refused on the CPU backend for the reason it names', async () => {
    expect((await onCpu(depthBiasClamp)).skipped).toContain(depthBiasClamp.refusedOnCpu);
  });
});
