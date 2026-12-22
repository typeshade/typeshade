import { describe, expect, it } from 'bun:test';
import { DispatchBatch, type ComputeEntry, type GpuDevice } from './host-entry.js';

const entry = { name: 'main', fn: 'main', wgsl: 'wgsl', wg: [1, 1, 1], bindings: [] };

function deviceCreating(creations: { count: number }, failures: number): GpuDevice {
  return {
    createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }),
    createPipelineLayout: () => ({}),
    createBindGroupLayout: () => ({}),
    createComputePipelineAsync: async () => {
      creations.count += 1;
      if (creations.count <= failures) throw new Error('creation fails');
      return {};
    },
  } as unknown as GpuDevice;
}

const add = (batch: DispatchBatch, e: object) =>
  batch.add(e as ComputeEntry, {} as never, {} as never);

describe('the pipeline of a dispatch batch', () => {
  it('is made again by the next dispatch after a creation the device rejected', async () => {
    const creations = { count: 0 };
    const batch = new DispatchBatch(deviceCreating(creations, 1));
    await expect(add(batch, entry)).rejects.toThrow('creation fails');
    await expect(add(batch, entry)).resolves.toBeUndefined();
    expect(creations.count).toBe(2);
    await add(batch, entry);
    expect(creations.count).toBe(2);
  });

  it('is made once for dispatches at the same time', async () => {
    const creations = { count: 0 };
    const batch = new DispatchBatch(deviceCreating(creations, 0));
    await Promise.all([add(batch, entry), add(batch, entry)]);
    expect(creations.count).toBe(1);
  });
});
