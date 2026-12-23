import { describe, expect, it } from 'bun:test';
import type { ComputeEntry } from '../host-entry.js';
import type { GpuDevice } from './gpu-types.js';
import { pipelineFor } from './pipelines.js';

const entry = {
  name: 'main',
  fn: 'main',
  wgsl: 'wgsl',
  wg: [1, 1, 1],
  bindings: [],
} as unknown as ComputeEntry;

describe('the pipeline of an entry', () => {
  it('is compiled asynchronously, over a layout written out from its bindings', async () => {
    const layout = {};
    const made: { layout: unknown }[] = [];
    let synchronous = 0;
    const device = {
      createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }),
      createBindGroupLayout: () => ({}),
      createPipelineLayout: () => layout,
      createComputePipeline: () => ++synchronous,
      createComputePipelineAsync: async (d: { layout: unknown }) => void made.push(d),
    } as unknown as GpuDevice;
    await pipelineFor(device, entry);
    expect(synchronous).toBe(0);
    expect(made.map((d) => d.layout === layout)).toEqual([true]);
  });
});
