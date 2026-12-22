import { describe, expect, it } from 'bun:test';
import { onCpu } from '../../../testing/rhi-case.js';
import { blendConstant } from './blend-constant.js';

describe(blendConstant.name, () => {
  it('is refused on the CPU backend for the reason it names', async () => {
    expect((await onCpu(blendConstant)).skipped).toContain(blendConstant.refusedOnCpu);
  });
});
