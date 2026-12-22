import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { indirectDispatch } from './indirect-dispatch.js';

describe(indirectDispatch.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(indirectDispatch))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(indirectDispatch))).not.toEqual([]);
  });
});
