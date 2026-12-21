import { describe, expect, it } from 'bun:test';
import { onCpu } from '../../../testing/rhi-case.js';
import { stencilReference } from './stencil-reference.js';

describe(stencilReference.name, () => {
  it('is refused on the CPU backend for the reason it names', async () => {
    expect((await onCpu(stencilReference)).skipped).toContain(stencilReference.refusedOnCpu);
  });
});
