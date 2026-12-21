import { describe, expect, it } from 'bun:test';
import { onCpu } from '../../../testing/rhi-case.js';
import { linearMagnification } from './linear-magnification.js';

describe(linearMagnification.name, () => {
  it('is refused on the CPU backend for the reason it names', async () => {
    expect((await onCpu(linearMagnification)).skipped).toContain(linearMagnification.refusedOnCpu);
  });
});
