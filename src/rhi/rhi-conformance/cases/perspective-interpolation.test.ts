import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { perspectiveInterpolation } from './perspective-interpolation.js';

describe(perspectiveInterpolation.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(perspectiveInterpolation))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(perspectiveInterpolation))).not.toEqual([]);
  });
});
