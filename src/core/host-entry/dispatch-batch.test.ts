import { describe, expect, it } from 'bun:test';
import type { Checked, ComputeEntry } from '../host-entry.js';
import { bindCacheStats } from './bind-groups.js';
import { DispatchBatch } from './dispatch-batch.js';
import type { GpuDevice } from './gpu-types.js';
import { pendingClears } from './pending-clears.js';
import type { GpuCounts } from './workgroups.js';

interface Made {
  destroyed: boolean;
}

function fakeDevice() {
  const made: Made[] = [];
  const fault = { refuse: false, submit: false, submits: 0 };
  const log: string[] = [];
  const writes: ArrayBuffer[] = [];
  const buffer = ({ size }: { size: number }) => {
    const b = {
      destroyed: false,
      mapAsync: async () => undefined,
      getMappedRange: () => new ArrayBuffer(size),
      unmap: () => undefined,
      destroy: () => void (b.destroyed = true),
    };
    made.push(b);
    return b;
  };
  const pass = {
    setPipeline: () => undefined,
    setBindGroup: () => undefined,
    dispatchWorkgroups: () => undefined,
    end: () => undefined,
  };
  const device = {
    features: new Set(['timestamp-query']),
    createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }),
    createPipelineLayout: () => ({}),
    createBindGroupLayout: () => ({}),
    createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
    createQuerySet: () => ({ destroy: () => undefined }),
    createBindGroup: () => ({}),
    createBuffer: buffer,
    createCommandEncoder: () => ({
      beginComputePass: () => pass,
      copyBufferToBuffer: () => undefined,
      resolveQuerySet: () => undefined,
      finish: () => ({}),
    }),
    pushErrorScope: () => undefined,
    popErrorScope: async () => (fault.refuse ? { message: 'refused' } : null),
    queue: {
      writeBuffer: (_: unknown, __: number, data: ArrayBuffer) => {
        log.push('write');
        writes.push(data);
      },
      submit: () => {
        if (fault.submit) throw new Error('no submit');
        log.push('submit');
        fault.submits++;
      },
    },
  } as unknown as GpuDevice;
  return { device, made, fault, buffer, log, writes };
}

const bare: ComputeEntry = {
  name: 'main',
  fn: 'main',
  wgsl: 'wgsl',
  wg: [1, 1, 1],
  bindings: [],
} as unknown as ComputeEntry;

const writing = {
  ...bare,
  log: { group: 1, binding: 0, sites: [] },
  bindings: [
    {
      name: 'out',
      s: 'array<f32>',
      space: 'storage',
      group: 0,
      binding: 0,
      writes: true,
      layout: { k: 'a', e: { k: 's', t: 'f32' }, n: null, st: 4 },
    },
  ],
} as unknown as ComputeEntry;

const scaled = {
  ...bare,
  bindings: [
    {
      name: 'k',
      s: 'f32',
      space: 'uniform',
      group: 0,
      binding: 0,
      writes: false,
      layout: { k: 's', t: 'f32' },
    },
  ],
} as unknown as ComputeEntry;

const checked = (values: Record<string, unknown> = {}): Checked => ({
  values,
  images: new Map(),
  samplers: new Map(),
});

describe('the GPU time of a group of a batch', () => {
  it('is null once a flush holds more passes than a query set, and stays null', async () => {
    const { device } = fakeDevice();
    const times = new Map<number, number | null>();
    const batch = new DispatchBatch(device, undefined, times);
    batch.group = 0;
    const flush = async (passes: number) => {
      for (let i = 0; i < passes; i++) await batch.add(bare, checked(), [1, 1, 1]);
      await batch.flush();
    };
    await flush(1);
    expect(times.get(0)).toBe(0);
    await flush(2049);
    expect(times.get(0)).toBeNull();
    await flush(1);
    expect(times.get(0)).toBeNull();
  });
});

describe('a dispatch taken into a batch', () => {
  it('belongs to the group set when add() was called', async () => {
    const counts: GpuCounts = { dispatches: 0, submissions: 0, groupDispatches: [] };
    const batch = new DispatchBatch(fakeDevice().device, counts);
    batch.group = 0;
    const added = batch.add(bare, checked(), [1, 1, 1]);
    batch.group = 1;
    await added;
    await batch.flush();
    expect(counts.groupDispatches).toEqual([1]);
  });

  it('is forgotten by discard(), which fails each read with no unhandled rejection', async () => {
    const { device, fault, buffer } = fakeDevice();
    const batch = new DispatchBatch(device);
    await batch.add(bare, checked(), [1, 1, 1]);
    batch.read(buffer({ size: 4 }), 0, 4);
    batch.discard();
    expect(batch.size).toBe(0);
    await batch.flush();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fault.submits).toBe(0);
  });
});

describe('a flush of a batch', () => {
  it.each(['none', 'refuse', 'submit'] as const)(
    'destroys each buffer it makes, also the console buffers (fault: %s)',
    async (fails) => {
      const { device, made, fault } = fakeDevice();
      if (fails !== 'none') fault[fails] = true;
      const batch = new DispatchBatch(device);
      await batch.add(writing, checked({ out: new Float32Array(2) }), [1, 1, 1]);
      const flushed = batch.flush();
      if (fails === 'none') await flushed;
      else await expect(flushed).rejects.toThrow(fails === 'submit' ? 'no submit' : 'refused');
      expect(made.length).toBeGreaterThanOrEqual(4);
      expect(made.filter((b) => !b.destroyed)).toEqual([]);
    },
  );

  it('writes its uniforms and submits them in one synchronous step', async () => {
    const { device, log } = fakeDevice();
    const batches = [new DispatchBatch(device), new DispatchBatch(device)];
    for (const batch of batches) await batch.add(scaled, checked({ k: 1 }), [1, 1, 1]);
    await Promise.all(batches.map((batch) => batch.flush()));
    expect(log).toEqual(['write', 'submit', 'write', 'submit']);
  });

  it('keeps no bind group over a buffer that it makes itself', async () => {
    const { device } = fakeDevice();
    const batch = new DispatchBatch(device);
    await batch.add(writing, checked({ out: new Float32Array(2) }), [1, 1, 1]);
    await batch.flush();
    expect(bindCacheStats(device).groups).toBe(0);
  });

  it('writes zeros for a pending clear on a device with no clearBuffer()', async () => {
    const { device, buffer, writes } = fakeDevice();
    const resident = buffer({ size: 12 });
    const pending = { clearPending: true, gpu: { size: 12 } };
    pendingClears.set(resident, pending);
    const batch = new DispatchBatch(device);
    const bound = { ...checked(), onDevice: new Map([['out', resident]]) };
    await batch.add(writing, bound, [1, 1, 1]);
    await batch.flush();
    expect(writes.map((w) => [...new Uint8Array(w)])).toEqual([Array(12).fill(0)]);
    expect(pending.clearPending).toBe(false);
  });

  it('fails each read with the error that stopped the submission', async () => {
    const { device, fault, buffer } = fakeDevice();
    fault.submit = true;
    const batch = new DispatchBatch(device);
    const read = batch.read(buffer({ size: 4 }), 0, 4);
    const failed = read.then(
      () => 'read',
      (error: Error) => error.message,
    );
    await expect(batch.flush()).rejects.toThrow('no submit');
    const late = new Promise((resolve) => setTimeout(() => resolve('pending'), 50));
    expect(await Promise.race([failed, late])).toBe('no submit');
  });
});
