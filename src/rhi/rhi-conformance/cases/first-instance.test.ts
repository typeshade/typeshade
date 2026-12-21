import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { firstInstance } from './first-instance.js';

describe(firstInstance.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(firstInstance))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(firstInstance))).not.toEqual([]);
  });
});
