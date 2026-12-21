import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { unknownTopology } from './unknown-topology.js';

describe(unknownTopology.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(unknownTopology))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(unknownTopology))).not.toEqual([]);
  });
});
