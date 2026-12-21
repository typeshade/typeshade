import { describe, expect, it } from 'bun:test';
import { onCpu } from '../../../testing/rhi-case.js';
import { mipDefaultSamplerOneLevel } from './mip-default-sampler-one-level.js';

describe(mipDefaultSamplerOneLevel.name, () => {
  it('is refused on the CPU backend for the reason it names', async () => {
    expect((await onCpu(mipDefaultSamplerOneLevel)).skipped).toContain(
      mipDefaultSamplerOneLevel.refusedOnCpu,
    );
  });
});
