import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { textureWriteRead } from './texture-write-read.js';

describe(textureWriteRead.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(textureWriteRead))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(textureWriteRead))).not.toEqual([]);
  });
});
