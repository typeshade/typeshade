import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { fillRule } from './fill-rule.js';

describe(fillRule.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(fillRule))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(fillRule))).not.toEqual([]);
  });
});
