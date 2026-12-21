import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { baseVertex } from './base-vertex.js';

describe(baseVertex.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(baseVertex))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(baseVertex))).not.toEqual([]);
  });
});
