import { describe, expect, it } from 'bun:test';
import { CPU_MEMORY } from '../core/cpu-texture.js';
import { CpuMemoryTexture } from '../runtime/runtime/cpu-memory-texture.js';
import { cpuDevice } from './cpu.js';
import type { CpuTexture } from './cpu/canvas.js';
import type { RhiDevice, RhiTextureDesc } from './rhi.js';

const desc = (w: number, h: number, mipLevelCount?: number): RhiTextureDesc => ({
  size: [w, h, 1],
  format: 'r8unorm',
  usage: ['sampled', 'copy-src', 'copy-dst'],
  ...(mipLevelCount === undefined ? {} : { mipLevelCount }),
});

describe('mip levels of a CPU RHI texture', () => {
  it('sizes the levels of 5x3 with 3 levels', async () => {
    const device = cpuDevice();
    const t = device.createTexture(desc(5, 3, 3));
    expect(t.mipLevelCount).toBe(3);
    const sizes = await Promise.all(
      [0, 1, 2].map((l) => device.readTexture(t, 1, { mipLevel: l })),
    );
    expect(sizes.map((s) => s.length)).toEqual([15, 2, 1]);
  });

  it('sizes the levels of 100x37 with 7 levels', async () => {
    const device = cpuDevice();
    const t = device.createTexture(desc(100, 37, 7));
    const lengths = await Promise.all(
      [0, 1, 2, 3, 4, 5, 6].map((l) => device.readTexture(t, 1, { mipLevel: l })),
    );
    expect(lengths.map((s) => s.length)).toEqual([3700, 50 * 18, 25 * 9, 12 * 4, 6 * 2, 3, 1]);
  });

  it('keeps one level at offset 0 and reports a count of 1 without the field', () => {
    const t = cpuDevice().createTexture(desc(4, 4)) as CpuTexture;
    expect(t.mipLevelCount).toBe(1);
    expect(t.bytes.length).toBe(16);
  });

  it('round trips a write and a read by level without touching other levels', async () => {
    const device = cpuDevice();
    const t = device.createTexture(desc(5, 3, 3));
    device.writeTexture(t, Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]), {
      bytesPerRow: 5,
      width: 5,
      height: 3,
    });
    device.writeTexture(t, Uint8Array.from([20, 21, 22, 23]), {
      bytesPerRow: 2,
      width: 2,
      height: 1,
      mipLevel: 1,
    });
    device.writeTexture(t, Uint8Array.from([30]), {
      bytesPerRow: 1,
      width: 1,
      height: 1,
      mipLevel: 2,
    });
    expect([...(await device.readTexture(t, 1, { mipLevel: 0 }))]).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
    ]);
    expect([...(await device.readTexture(t, 1, { mipLevel: 1 }))]).toEqual([20, 21]);
    expect([...(await device.readTexture(t, 1, { mipLevel: 2 }))]).toEqual([30]);
  });

  it('refuses a level, a count and a view range that are out of range', async () => {
    const device = cpuDevice();
    const t = device.createTexture(desc(5, 3, 3));
    expect(() =>
      device.writeTexture(t, new Uint8Array(1), {
        bytesPerRow: 1,
        width: 1,
        height: 1,
        mipLevel: 3,
      }),
    ).toThrow(TypeError);
    await expect(device.readTexture(t, 1, { mipLevel: 3 })).rejects.toThrow(
      'readTexture: mip level 3 is not one of the 3 levels of this texture.',
    );
    expect(() => device.createTexture(desc(5, 3, 0))).toThrow(TypeError);
    expect(() => device.createTexture(desc(5, 3, 4))).toThrow('outside 1..3');
    expect(() => device.createView(t, { baseMipLevel: 2, mipLevelCount: 2 })).toThrow(TypeError);
    expect(() => device.createView(t, { mipLevelCount: 0 })).toThrow(TypeError);
    expect(() => device.createView(t, { baseMipLevel: 1 })).not.toThrow();
  });

  it('refuses a layered or 3D texture with more than one level', () => {
    const device = cpuDevice();
    expect(() => device.createTexture({ ...desc(4, 4, 2), size: [4, 4, 2] })).toThrow(
      'not supported yet',
    );
    expect(() => device.createTexture({ ...desc(4, 4, 2), dimension: '3d' })).toThrow(
      'not supported yet',
    );
  });

  it('records the view range and the sampler clamps', () => {
    const device = cpuDevice();
    const t = device.createTexture(desc(8, 8, 4));
    const view = device.createView(t, { baseMipLevel: 1, mipLevelCount: 2 }) as unknown as {
      baseMipLevel: number;
      mipLevelCount: number;
    };
    expect([view.baseMipLevel, view.mipLevelCount]).toEqual([1, 2]);
    const all = device.createView(t) as unknown as { baseMipLevel: number; mipLevelCount: number };
    expect([all.baseMipLevel, all.mipLevelCount]).toEqual([0, 4]);
    const base = {
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      addressModeW: 'repeat',
    } as const;
    const sampler = device.createSampler({
      ...base,
      magFilter: 'linear',
      minFilter: 'linear',
      lodMinClamp: 1,
      lodMaxClamp: 3,
    } as never) as unknown as { lodMinClamp: number; lodMaxClamp: number };
    expect([sampler.lodMinClamp, sampler.lodMaxClamp]).toEqual([1, 3]);
    expect(() =>
      device.createSampler({ ...base, lodMinClamp: 4, lodMaxClamp: 2 } as never),
    ).toThrow('createSampler: the lod clamps 4..2 are not a range from 0.');
    expect(() => device.createSampler({ ...base, lodMinClamp: -1 } as never)).toThrow(
      'createSampler: the lod clamps -1..32 are not a range from 0.',
    );
    expect(() => device.createSampler({ ...base, lodMaxClamp: Number.NaN } as never)).toThrow(
      'createSampler: the lod clamps 0..NaN are not a range from 0.',
    );
  });

  it('refuses a write region larger than its level and leaves the next level alone', async () => {
    const device = cpuDevice();
    const t = device.createTexture(desc(4, 4, 3));
    expect(() =>
      device.writeTexture(t, new Uint8Array(16).fill(9), {
        bytesPerRow: 4,
        width: 4,
        height: 4,
        mipLevel: 1,
      }),
    ).toThrow('writeTexture: the region 0, 0, 4x4 is outside level 1, which is 2x2.');
    expect(() =>
      device.writeTexture(t, new Uint8Array(16), {
        bytesPerRow: 4,
        width: 2,
        height: 3,
        mipLevel: 1,
      }),
    ).toThrow(TypeError);
    expect([...(await device.readTexture(t, 1, { mipLevel: 2 }))]).toEqual([0]);
  });

  it('names a zero-size texture without an infinite range', () => {
    expect(() => cpuDevice().createTexture(desc(0, 0, 2))).toThrow(
      'createTexture: mipLevelCount 2 is outside 1..1 for a 0x0 texture.',
    );
  });

  it('exposes every level of a multi-level texture as kernel memory', async () => {
    const device = cpuDevice();
    const withLevels = (count: number): RhiDevice =>
      Object.assign(Object.create(device) as RhiDevice, {
        createTexture: (d: RhiTextureDesc) => device.createTexture({ ...d, mipLevelCount: count }),
      });
    const options = { size: [4, 4] as [number, number], format: 'rgba8unorm' };
    const multi = new CpuMemoryTexture(withLevels(3), options, () => undefined);
    const { texture } = await multi[CPU_MEMORY]();
    expect(texture.levels).toBe(3);
    texture.store([0, 0], [1, 0, 0, 0]);
    expect(texture.dimensions(1)).toEqual([2, 2]);
    expect(texture.load([0, 0], 2)).toEqual([0, 0, 0, 0]);
    expect(texture.texels.length).toBe((16 + 4 + 1) * 4);
    const single = new CpuMemoryTexture(withLevels(1), options, () => undefined);
    expect((await single[CPU_MEMORY]()).texture.width).toBe(4);
  });
});
