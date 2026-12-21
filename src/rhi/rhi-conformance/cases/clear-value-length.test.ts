import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { clearValueLength } from './clear-value-length.js';

describe(clearValueLength.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(clearValueLength))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(clearValueLength))).not.toEqual([]);
  });
});
