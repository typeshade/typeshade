import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { indexedInstancedQuad } from './indexed-instanced-quad.js';

describe(indexedInstancedQuad.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(indexedInstancedQuad))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(indexedInstancedQuad))).not.toEqual([]);
  });
});
