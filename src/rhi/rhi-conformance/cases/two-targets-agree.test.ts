import { describe, expect, it } from 'bun:test';
import { onCpu } from '../../../testing/rhi-case.js';
import { twoTargetsAgree } from './two-targets-agree.js';

describe(twoTargetsAgree.name, () => {
  it('is refused on the CPU backend for the reason it names', async () => {
    expect((await onCpu(twoTargetsAgree)).skipped).toContain(twoTargetsAgree.refusedOnCpu);
  });
});
