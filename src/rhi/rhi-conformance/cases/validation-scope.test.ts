import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { validationScope } from './validation-scope.js';

describe(validationScope.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(validationScope))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(validationScope))).not.toEqual([]);
  });
});
