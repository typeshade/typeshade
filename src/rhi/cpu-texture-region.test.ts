import { describe, expect, it } from 'vitest';
import { cpuDevice } from './cpu.js';
import type { RhiDevice, RhiTexture, RhiTextureWrite } from './rhi.js';

const make = (device: RhiDevice, w: number, h: number, layers: number, mips = 1): RhiTexture =>
  device.createTexture({
    size: [w, h, layers],
    format: 'r8unorm',
    usage: ['sampled', 'copy-src', 'copy-dst'],
    mipLevelCount: mips,
  });
const write = (device: RhiDevice, t: RhiTexture, bytes: number[], region: RhiTextureWrite) =>
  device.writeTexture(t, Uint8Array.from(bytes), region);
const read = async (device: RhiDevice, t: RhiTexture, target = {}) => [
  ...(await device.readTexture(t, 1, target)),
];

describe('a region write of the CPU RHI', () => {
  it('writes a region at the origin and leaves the rest zero', async () => {
    const device = cpuDevice();
    const t = make(device, 4, 4, 1);
    write(device, t, [1, 2, 3, 4], { bytesPerRow: 2, width: 2, height: 2 });
    expect(await read(device, t)).toEqual([1, 2, 0, 0, 3, 4, 0, 0, ...new Array(8).fill(0)]);
  });

  it('writes at an origin and keeps each row inside its own row', async () => {
    const device = cpuDevice();
    const t = make(device, 4, 4, 1);
    write(device, t, [1, 2, 9, 9, 3, 4, 9, 9], {
      bytesPerRow: 4,
      width: 2,
      height: 2,
      origin: [2, 1],
    });
    expect(await read(device, t)).toEqual([0, 0, 0, 0, 0, 0, 1, 2, 0, 0, 3, 4, 0, 0, 0, 0]);
  });

  it('writes one layer of a 3-layer texture and reads that layer', async () => {
    const device = cpuDevice();
    const t = make(device, 2, 2, 3);
    expect(t.layers).toBe(3);
    write(device, t, [5, 6, 7, 8], { bytesPerRow: 2, width: 2, height: 2, layer: 1 });
    expect(await read(device, t, { layer: 0 })).toEqual([0, 0, 0, 0]);
    expect(await read(device, t, { layer: 1 })).toEqual([5, 6, 7, 8]);
    expect(await read(device, t, { layer: 2 })).toEqual([0, 0, 0, 0]);
    expect(await read(device, t)).toEqual([0, 0, 0, 0]);
  });

  it('writes a level and a layer together', async () => {
    const device = cpuDevice();
    const t = make(device, 4, 4, 1, 3);
    write(device, t, [1, 2], { bytesPerRow: 2, width: 2, height: 1, mipLevel: 1, origin: [0, 1] });
    expect(await read(device, t, { mipLevel: 1 })).toEqual([0, 0, 1, 2]);
    expect(await read(device, t, { mipLevel: 0 })).toEqual(new Array(16).fill(0));
    expect(await read(device, t, { mipLevel: 2 })).toEqual([0]);
  });

  it('does not spill a write at the last row into the next level', async () => {
    const device = cpuDevice();
    const t = make(device, 4, 4, 1, 3);
    write(device, t, [9, 9, 9, 9], { bytesPerRow: 4, width: 4, height: 1, origin: [0, 3] });
    expect(await read(device, t, { mipLevel: 1 })).toEqual([0, 0, 0, 0]);
    expect(await read(device, t, { mipLevel: 2 })).toEqual([0]);
  });

  it('does not spill a layer write into the next layer', async () => {
    const device = cpuDevice();
    const t = make(device, 2, 2, 3);
    write(device, t, [1, 2], { bytesPerRow: 2, width: 2, height: 1, layer: 0, origin: [0, 1] });
    expect(await read(device, t, { layer: 0 })).toEqual([0, 0, 1, 2]);
    expect(await read(device, t, { layer: 1 })).toEqual([0, 0, 0, 0]);
  });

  it('refuses a region that is outside the level and writes nothing', async () => {
    const device = cpuDevice();
    const t = make(device, 4, 4, 1);
    const w = (region: Partial<RhiTextureWrite>) => () =>
      write(device, t, new Array(16).fill(9), { bytesPerRow: 4, width: 2, height: 2, ...region });
    expect(w({ origin: [3, 3] })).toThrow(
      'writeTexture: the region 3, 3, 2x2 is outside level 0, which is 4x4.',
    );
    expect(w({ origin: [3, 0] })).toThrow(TypeError);
    expect(w({ width: 5 })).toThrow(TypeError);
    expect(await read(device, t)).toEqual(new Array(16).fill(0));
  });

  it('refuses a bad origin, a bad size, a bad layer and a bad level', async () => {
    const device = cpuDevice();
    const t = make(device, 4, 4, 2, 1);
    const w = (region: Partial<RhiTextureWrite>) => () =>
      write(device, t, new Array(16).fill(9), { bytesPerRow: 4, width: 2, height: 2, ...region });
    expect(w({ origin: [-1, 0] })).toThrow('the origin -1, 0 is not a pair of whole numbers');
    expect(w({ origin: [0.5, 0] })).toThrow('the origin 0.5, 0 is not a pair of whole numbers');
    expect(w({ width: 0 })).toThrow('the region size 0x2 is smaller than 1x1');
    expect(w({ height: 0 })).toThrow('the region size 2x0 is smaller than 1x1');
    expect(w({ layer: 2 })).toThrow('writeTexture: layer 2 is outside a texture of 2 layers.');
    expect(w({ layer: -1 })).toThrow(TypeError);
    expect(w({ layer: 0.5 })).toThrow(TypeError);
    expect(w({ mipLevel: 1 })).toThrow('mip level 1 is outside a texture of 1 levels');
    await expect(read(device, t, { layer: 2 })).rejects.toThrow(
      'readTexture: layer 2 is outside a texture of 2 layers.',
    );
    await expect(read(device, t, { layer: 1.5 })).rejects.toThrow(TypeError);
    await expect(read(device, t, { mipLevel: 1 })).rejects.toThrow('outside a texture of 1 levels');
  });
});
