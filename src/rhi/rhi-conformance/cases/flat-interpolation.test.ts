import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { flatInterpolation } from './flat-interpolation.js';

describe(flatInterpolation.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(flatInterpolation))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(flatInterpolation))).not.toEqual([]);
  });
});
