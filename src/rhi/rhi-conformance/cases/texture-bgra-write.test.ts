import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { textureBgraWrite } from './texture-bgra-write.js';

describe(textureBgraWrite.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(textureBgraWrite))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(textureBgraWrite))).not.toEqual([]);
  });
});
