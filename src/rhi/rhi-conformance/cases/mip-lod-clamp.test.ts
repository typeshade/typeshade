import { describe, expect, it } from 'bun:test';
import { onCpu } from '../../../testing/rhi-case.js';
import { mipLodClamp } from './mip-lod-clamp.js';

describe(mipLodClamp.name, () => {
  it('is refused on the CPU backend for the reason it names', async () => {
    expect((await onCpu(mipLodClamp)).skipped).toContain(mipLodClamp.refusedOnCpu);
  });
});
