import { describe, expect, it } from 'bun:test';
import { onCpu } from '../../../testing/rhi-case.js';
import { mipGenerateRgb10a2 } from './mip-generate-rgb10a2.js';

describe(mipGenerateRgb10a2.name, () => {
  it('is refused on the CPU backend for the reason it names', async () => {
    expect((await onCpu(mipGenerateRgb10a2)).skipped).toContain(mipGenerateRgb10a2.refusedOnCpu);
  });
});
