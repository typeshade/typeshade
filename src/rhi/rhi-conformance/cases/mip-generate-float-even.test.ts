import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { mipGenerateFloatEven } from './mip-generate-float-even.js';

describe(mipGenerateFloatEven.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(mipGenerateFloatEven))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(mipGenerateFloatEven))).not.toEqual([]);
  });
});
