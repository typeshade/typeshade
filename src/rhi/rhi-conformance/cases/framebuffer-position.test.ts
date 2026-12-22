import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { framebufferPosition } from './framebuffer-position.js';

describe(framebufferPosition.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(framebufferPosition))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(framebufferPosition))).not.toEqual([]);
  });
});
