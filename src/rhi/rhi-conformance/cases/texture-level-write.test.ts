import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { textureLevelWrite } from './texture-level-write.js';

describe(textureLevelWrite.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(textureLevelWrite))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(textureLevelWrite))).not.toEqual([]);
  });
});
