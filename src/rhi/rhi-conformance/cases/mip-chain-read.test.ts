import { describe, expect, it } from 'bun:test';
import { differences } from '../../rhi-conformance.js';
import { onCpu, onPerturbedCpu } from '../../../testing/rhi-case.js';
import { mipChainRead } from './mip-chain-read.js';

describe(mipChainRead.name, () => {
  it('gives its answer on the CPU backend', async () => {
    expect(differences(await onCpu(mipChainRead))).toEqual([]);
  });

  it('differs when the reads are perturbed', async () => {
    expect(differences(await onPerturbedCpu(mipChainRead))).not.toEqual([]);
  });
});
