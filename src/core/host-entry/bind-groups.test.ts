import { describe, expect, it } from 'bun:test';
import type { DrawBinding } from '../host-entry.js';
import { forgetBuffer, keepBuffer } from './bind-cache.js';
import { bindCacheStats, bindGroupFor, offsetsOf, uniformsOf } from './bind-groups.js';
import type { GpuBuffer, GpuDevice, GpuPipeline } from './gpu-types.js';

function fakeDevice() {
  const made = { groups: 0 };
  const device = {
    createBindGroup: () => ({ id: ++made.groups }),
    createBuffer: () => ({ destroy: () => undefined }),
    queue: { writeBuffer: () => undefined },
  } as unknown as GpuDevice;
  const pipeline = { getBindGroupLayout: () => ({}) } as GpuPipeline;
  const group = (buffer: GpuBuffer, at?: { offset?: number; size?: number }) =>
    bindGroupFor(device, pipeline, 0, [{ binding: 0, resource: { buffer, ...at } }]);
  return { device, made, group };
}

const buffer = () => ({}) as GpuBuffer;

describe('the bind groups a device keeps', () => {
  it('are one for each offset and each size of a kept buffer', () => {
    const { group } = fakeDevice();
    const b = keepBuffer(buffer());
    const whole = group(b);
    expect(group(b)).toBe(whole);
    expect(group(b, { offset: 256 })).not.toBe(whole);
    expect(group(b, { size: 16 })).not.toBe(whole);
  });

  it('are not kept over a buffer after forgetBuffer()', () => {
    const { device, group } = fakeDevice();
    const b = keepBuffer(buffer());
    group(b);
    forgetBuffer(device, b);
    expect(group(b)).not.toBe(group(b));
    expect(bindCacheStats(device)).toMatchObject({ groups: 0, keys: 0 });
  });

  it('start again past 512 groups, with the keys of the buffers', () => {
    const { device, group } = fakeDevice();
    for (let i = 0; i < 512; i++) group(keepBuffer(buffer()));
    expect(bindCacheStats(device)).toMatchObject({ clears: 0, groups: 512, keys: 512 });
    group(keepBuffer(buffer()));
    expect(bindCacheStats(device)).toMatchObject({ clears: 1, groups: 1, keys: 1 });
  });

  it('are dropped over the uniform buffer that a larger one replaces', () => {
    const { device, group } = fakeDevice();
    const uniform = (bytes: number) => {
      const binding = {
        name: 'u',
        space: 'uniform',
        group: 0,
        binding: 0,
        writes: false,
        layout: { k: 'a', e: { k: 's', t: 'f32' }, n: null, st: 4 },
      };
      const taken = [
        {
          e: { bindings: [binding] },
          checked: { values: { u: new Float32Array(bytes / 4) } },
        },
      ];
      return uniformsOf(device, taken as never)[0]!
        .values()
        .next().value!.buffer;
    };
    group(uniform(16));
    expect(bindCacheStats(device).groups).toBe(1);
    uniform(8192);
    expect(bindCacheStats(device)).toMatchObject({ groups: 0, keys: 0, uniformBytes: 8192 });
  });
});

describe('the dynamic offsets of a group', () => {
  it('are its uniforms in the order of their binding numbers', () => {
    const at = (binding: number, group = 0) =>
      ({ space: 'uniform', group, binding }) as DrawBinding;
    const bindings = [at(2), at(0), at(1, 1)];
    const offsets = new Map([
      [bindings[0]!, 512],
      [bindings[1]!, 0],
      [bindings[2]!, 256],
    ]);
    expect(offsetsOf(bindings, 0, offsets)).toEqual([0, 512]);
  });
});
