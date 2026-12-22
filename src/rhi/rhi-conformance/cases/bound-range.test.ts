import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { boundRange } from './bound-range.js';

describe(boundRange.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(boundRange))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(boundRange))).not.toEqual([]);
  });
});
