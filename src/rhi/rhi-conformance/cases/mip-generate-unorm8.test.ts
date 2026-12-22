import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { mipGenerateUnorm8 } from './mip-generate-unorm8.js';

describe(mipGenerateUnorm8.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(mipGenerateUnorm8))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(mipGenerateUnorm8))).not.toEqual([]);
  });
});
