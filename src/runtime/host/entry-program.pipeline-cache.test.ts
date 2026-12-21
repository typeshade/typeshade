import { afterEach, describe, expect, it } from 'bun:test';
import { configure } from '../../core/resident.js';
import { fakeGpu, loadEntries } from '../../core/testing/entry-program-harness.js';
import { hostFace } from '../../compiler/ts/host-face.js';

afterEach(() => {
  configure({ runtime: null });
  configure({});
});

describe('the pipeline of an entry call on the WebGPU tier', () => {
  it('is made again by the next call after a creation the device rejected', async () => {
    const gpu = fakeGpu();
    const device = gpu.device as unknown as {
      createComputePipelineAsync?: () => Promise<object>;
    };
    const creations = { count: 0 };
    device.createComputePipelineAsync = async () => {
      creations.count += 1;
      if (creations.count === 1) throw new Error('creation fails');
      return { getBindGroupLayout: () => ({}) };
    };
    configure({ runtime: { device: gpu.device }, prefer: ['webgpu'] });
    const m = await loadEntries(hostFace);
    const call = () =>
      m.scale(
        {
          params: { k: 2 },
          xs: new Float32Array(1),
          out: new Float32Array(1),
          total: new Float32Array(1),
        },
        1,
      );
    await expect(call()).rejects.toThrow('creation fails');
    await expect(call()).resolves.toBeUndefined();
    expect(creations.count).toBe(2);
  });
});
