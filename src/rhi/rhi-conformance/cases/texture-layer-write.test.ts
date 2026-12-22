import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { textureLayerWrite } from './texture-layer-write.js';

describe(textureLayerWrite.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(textureLayerWrite))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(textureLayerWrite))).not.toEqual([]);
  });
});
