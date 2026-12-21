import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { flatIndexedCopy } from './flat-indexed-copy.js';

describe(flatIndexedCopy.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(flatIndexedCopy))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(flatIndexedCopy))).not.toEqual([]);
  });
});
