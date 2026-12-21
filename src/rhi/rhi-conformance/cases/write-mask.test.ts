import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { writeMask } from './write-mask.js';

describe(writeMask.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(writeMask))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(writeMask))).not.toEqual([]);
  });
});
