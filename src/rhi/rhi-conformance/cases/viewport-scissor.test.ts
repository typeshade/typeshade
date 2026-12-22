import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { viewportScissor } from './viewport-scissor.js';

describe(viewportScissor.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(viewportScissor))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(viewportScissor))).not.toEqual([]);
  });
});
