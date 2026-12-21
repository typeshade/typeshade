import { describe, expect, it } from 'bun:test';
import { onCpu } from '../../../testing/rhi-case.js';
import { flatStrip } from './flat-strip.js';

describe(flatStrip.name, () => {
  it('is refused on the CPU backend for the reason it names', async () => {
    expect((await onCpu(flatStrip)).skipped).toContain(flatStrip.refusedOnCpu);
  });
});
