import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { writePastEnd } from './write-past-end.js';

describe(writePastEnd.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(writePastEnd))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(writePastEnd))).not.toEqual([]);
  });
});
