import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { culling } from './culling.js';

describe(culling.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(culling))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(culling))).not.toEqual([]);
  });
});
