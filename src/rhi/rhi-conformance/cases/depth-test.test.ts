import { describe, expect, it } from 'bun:test';
import { onCpu } from '../../../testing/rhi-case.js';
import { depthTest } from './depth-test.js';

describe(depthTest.name, () => {
  it('is refused on the CPU backend for the reason it names', async () => {
    expect((await onCpu(depthTest)).skipped).toContain(depthTest.refusedOnCpu);
  });
});
