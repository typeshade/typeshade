import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { mipGenerateWorkedCases } from './mip-generate-worked-cases.js';

describe(mipGenerateWorkedCases.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(mipGenerateWorkedCases))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(mipGenerateWorkedCases))).not.toEqual([]);
  });
});
