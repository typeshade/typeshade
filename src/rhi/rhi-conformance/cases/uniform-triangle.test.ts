import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { uniformTriangle } from './uniform-triangle.js';

describe(uniformTriangle.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(uniformTriangle))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(uniformTriangle))).not.toEqual([]);
  });
});
