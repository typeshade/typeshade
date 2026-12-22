import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { computeDispatch } from './compute-dispatch.js';

describe(computeDispatch.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(computeDispatch))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(computeDispatch))).not.toEqual([]);
  });
});
