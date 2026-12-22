import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { mipRenderLevel } from './mip-render-level.js';

describe(mipRenderLevel.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(mipRenderLevel))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(mipRenderLevel))).not.toEqual([]);
  });
});
