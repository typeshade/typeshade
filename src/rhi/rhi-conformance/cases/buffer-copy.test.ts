import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { bufferCopy } from './buffer-copy.js';

describe(bufferCopy.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(bufferCopy))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(bufferCopy))).not.toEqual([]);
  });
});
