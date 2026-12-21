import { describe, expect, it } from 'bun:test';
import { onCpu } from '../../../testing/rhi-case.js';
import { mipSampleWhileRendering } from './mip-sample-while-rendering.js';

describe(mipSampleWhileRendering.name, () => {
  it('is refused on the CPU backend for the reason it names', async () => {
    expect((await onCpu(mipSampleWhileRendering)).skipped).toContain(
      mipSampleWhileRendering.refusedOnCpu,
    );
  });
});
