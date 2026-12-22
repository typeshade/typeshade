import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { textureRegionWrite } from './texture-region-write.js';

describe(textureRegionWrite.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(textureRegionWrite))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(textureRegionWrite))).not.toEqual([]);
  });
});
