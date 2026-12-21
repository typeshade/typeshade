import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { vertexFormats } from './vertex-formats.js';

describe(vertexFormats.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(vertexFormats))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(vertexFormats))).not.toEqual([]);
  });
});
