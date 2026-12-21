import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { nativeTexture } from './native-texture.js';

describe(nativeTexture.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(nativeTexture))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(nativeTexture))).not.toEqual([]);
  });
});
