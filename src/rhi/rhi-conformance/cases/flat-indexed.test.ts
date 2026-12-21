import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { flatIndexed } from './flat-indexed.js';

describe(flatIndexed.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(flatIndexed))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(flatIndexed))).not.toEqual([]);
  });
});
