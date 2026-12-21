import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { indirectDraw } from './indirect-draw.js';

describe(indirectDraw.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(indirectDraw))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(indirectDraw))).not.toEqual([]);
  });
});
