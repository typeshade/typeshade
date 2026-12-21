import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { firstIndex } from './first-index.js';

describe(firstIndex.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(firstIndex))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(firstIndex))).not.toEqual([]);
  });
});
