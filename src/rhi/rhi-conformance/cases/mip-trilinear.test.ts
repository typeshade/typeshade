import { describe, expect, it } from 'bun:test';
import { onCpu } from '../../../testing/rhi-case.js';
import { mipTrilinear } from './mip-trilinear.js';

describe(mipTrilinear.name, () => {
  it('is refused on the CPU backend for the reason it names', async () => {
    expect((await onCpu(mipTrilinear)).skipped).toContain(mipTrilinear.refusedOnCpu);
  });
});
