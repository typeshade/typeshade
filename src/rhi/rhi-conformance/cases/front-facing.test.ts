import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { frontFacing } from './front-facing.js';

describe(frontFacing.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(frontFacing))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(frontFacing))).not.toEqual([]);
  });
});
