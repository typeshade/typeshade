import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { readDestroyed } from './read-destroyed.js';

describe(readDestroyed.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(readDestroyed))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(readDestroyed))).not.toEqual([]);
  });
});
