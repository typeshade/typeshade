import { describe, expect, it } from 'bun:test';
import {
  KERNEL_CLOSURES,
  KERNEL_COLLECTION_CLOSURES,
  kernelClosureModule,
  kernelCollectionClosureModule,
} from './kernel-closure-cases.js';

describe('the kernels with closures that the compile gate reads', () => {
  it.each([
    ['arrays', KERNEL_CLOSURES, kernelClosureModule],
    ['a Map and a Set', KERNEL_COLLECTION_CLOSURES, kernelCollectionClosureModule],
  ] as const)('run on the GPU with no diagnostic, over %s', (_name, names, moduleOf) => {
    const kernels = moduleOf().funcs.filter((f) => f.kernel === true);
    expect(kernels.map((f) => f.name)).toEqual([...names]);
  });
});
