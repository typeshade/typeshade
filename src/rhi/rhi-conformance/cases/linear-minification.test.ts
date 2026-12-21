import { describe, expect, it } from 'bun:test';
import { onCpu } from '../../../testing/rhi-case.js';
import { linearMinification } from './linear-minification.js';

describe(linearMinification.name, () => {
  it('is refused on the CPU backend for the reason it names', async () => {
    expect((await onCpu(linearMinification)).skipped).toContain(linearMinification.refusedOnCpu);
  });
});
