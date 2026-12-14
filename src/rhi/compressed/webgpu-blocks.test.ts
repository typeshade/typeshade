import { describe, expect, it } from 'vitest';
import { cpuDevice } from '../cpu.js';
import { webgl2Device } from '../webgl2.js';
import { fakeGl } from '../webgl2-fake-gl.js';
import { webgpuDevice } from '../webgpu.js';

function fake() {
  const textures: object[] = [];
  const writes: unknown[][] = [];
  const native = {
    features: new Set<string>(),
    queue: { writeTexture: (...a: unknown[]) => void writes.push(a) },
    createTexture: (d: { size: number[]; format: string; mipLevelCount?: number }) => {
      textures.push(d);
      return {
        width: d.size[0],
        height: d.size[1],
        format: d.format,
        mipLevelCount: d.mipLevelCount ?? 1,
        depthOrArrayLayers: d.size[2],
        usage: 0x04 | 0x02,
      };
    },
  };
  return { rhi: webgpuDevice(native as never), textures, writes };
}

const make = (format: string, size: [number, number], extra = {}) => {
  const f = fake();
  const t = f.rhi.createTexture({
    size: [...size, 1],
    format,
    usage: ['sampled', 'copy-dst'],
    ...extra,
  });
  return { ...f, t };
};

describe('a compressed texture on the WebGPU RHI', () => {
  it('makes a texture with the usages TEXTURE_BINDING and COPY_DST only', () => {
    const { textures } = make('astc-8x8-unorm', [64, 32], { mipLevelCount: 4 });
    expect(textures).toEqual([
      { size: [64, 32, 1], format: 'astc-8x8-unorm', mipLevelCount: 4, usage: 0x04 | 0x02 },
    ]);
  });

  it('refuses a size that is not a multiple of the block, and takes one block', () => {
    const f = fake();
    const desc = { format: 'bc7-rgba-unorm', usage: ['sampled', 'copy-dst'] } as const;
    expect(() => f.rhi.createTexture({ ...desc, size: [7, 8, 1] })).toThrow(
      new TypeError(
        'createTexture: a bc7-rgba-unorm texture takes a size in multiples of 4 × 4. Got 7 × 8.',
      ),
    );
    expect(() => f.rhi.createTexture({ ...desc, size: [8, 6, 1] })).toThrow('Got 8 × 6.');
    expect(() => f.rhi.createTexture({ ...desc, size: [4, 4, 1] })).not.toThrow();
    expect(() =>
      f.rhi.createTexture({ ...desc, format: 'astc-10x5-unorm', size: [20, 10, 1] }),
    ).not.toThrow();
    expect(() =>
      f.rhi.createTexture({ ...desc, format: 'astc-10x5-unorm', size: [20, 12, 1] }),
    ).toThrow('multiples of 10 × 5. Got 20 × 12.');
  });

  it.each(['render', 'storage', 'copy-src'] as const)('refuses the usage %s', (usage) => {
    const f = fake();
    expect(() =>
      f.rhi.createTexture({
        size: [4, 4, 1],
        format: 'etc2-rgb8unorm',
        usage: ['sampled', usage],
      }),
    ).toThrow(
      new TypeError(
        `createTexture: an etc2-rgb8unorm texture is sampled only. It takes no ${usage === 'storage' ? 'storage' : `${usage} usage`}.`,
      ),
    );
  });

  it('refuses a sample count above 1 and a 3d dimension', () => {
    const f = fake();
    const desc = { size: [4, 4, 1], format: 'bc1-rgba-unorm', usage: ['sampled'] } as const;
    expect(() => f.rhi.createTexture({ ...desc, sampleCount: 4 })).toThrow(
      'createTexture: a bc1-rgba-unorm texture is sampled only. It takes no sampleCount.',
    );
    expect(() => f.rhi.createTexture({ ...desc, dimension: '3d' })).toThrow(
      'createTexture: a bc1-rgba-unorm texture is sampled only. It takes no dimension.',
    );
    expect(() => f.rhi.createTexture({ ...desc, sampleCount: 1, dimension: '2d' })).not.toThrow();
  });

  it('writes whole blocks with bytesPerRow from the blocks', () => {
    const { rhi, t, writes } = make('bc1-rgba-unorm', [16, 8]);
    const data = new Uint8Array(4 * 2 * 8);
    rhi.writeTexture(t, data, { bytesPerRow: 32, width: 16, height: 8 });
    const part = new Uint8Array(2 * 8);
    rhi.writeTexture(t, part, { bytesPerRow: 16, width: 8, height: 4, origin: [4, 4] });
    expect(writes).toEqual([
      [{ texture: t }, data, { bytesPerRow: 32, rowsPerImage: 2 }, [16, 8, 1]],
      [{ texture: t, origin: [4, 4, 0] }, part, { bytesPerRow: 16, rowsPerImage: 1 }, [8, 4, 1]],
    ]);
  });

  it('writes a 16-byte ASTC block of 8x8 texels at a block edge', () => {
    const { rhi, t, writes } = make('astc-8x8-unorm', [64, 64]);
    rhi.writeTexture(t, new Uint8Array(16), {
      bytesPerRow: 16,
      width: 8,
      height: 8,
      origin: [8, 16],
    });
    expect(writes[0]![0]).toEqual({ texture: t, origin: [8, 16, 0] });
  });

  it('refuses an origin one texel off a block edge, and takes the edge', () => {
    const { rhi, t } = make('bc1-rgba-unorm', [16, 16]);
    const data = new Uint8Array(8);
    const write = (origin: [number, number]) =>
      rhi.writeTexture(t, data, { bytesPerRow: 8, width: 4, height: 4, origin });
    expect(() => write([1, 0])).toThrow(
      new TypeError(
        'writeTexture: a bc1-rgba-unorm texture is written in blocks of 4 × 4. The region 1, 0, 4 × 4 cuts a block.',
      ),
    );
    expect(() => write([0, 5])).toThrow('The region 0, 5, 4 × 4 cuts a block.');
    expect(() => write([4, 4])).not.toThrow();
  });

  it('refuses a size that cuts a block unless it reaches the edge of the level', () => {
    const { rhi, t } = make('astc-6x6-unorm', [12, 12]);
    const write = (width: number, height: number, origin: [number, number] = [0, 0]) =>
      rhi.writeTexture(t, new Uint8Array(16 * Math.ceil(width / 6) * Math.ceil(height / 6)), {
        bytesPerRow: 16 * Math.ceil(width / 6),
        width,
        height,
        origin,
      });
    expect(() => write(5, 6)).toThrow('The region 0, 0, 5 × 6 cuts a block.');
    expect(() => write(6, 7)).toThrow('The region 0, 0, 6 × 7 cuts a block.');
    expect(() => write(6, 6)).not.toThrow();
    expect(() => write(12, 12)).not.toThrow();
  });

  it('refuses a data length one byte off, or one block less, and takes the exact length', () => {
    const { rhi, t } = make('bc7-rgba-unorm', [8, 8]);
    const write = (bytes: number) =>
      rhi.writeTexture(t, new Uint8Array(bytes), { bytesPerRow: 32, width: 8, height: 8 });
    expect(() => write(64)).not.toThrow();
    expect(() => write(65)).toThrow(
      new TypeError(
        'writeTexture: the region takes 64 bytes: 2 rows of 2 blocks of 16 bytes. Got 65.',
      ),
    );
    expect(() => write(63)).toThrow('Got 63.');
    expect(() => write(48)).toThrow('Got 48.');
  });

  it('refuses a bytesPerRow that is not the row of blocks', () => {
    const { rhi, t } = make('bc7-rgba-unorm', [8, 8]);
    expect(() =>
      rhi.writeTexture(t, new Uint8Array(64), { bytesPerRow: 256, width: 8, height: 8 }),
    ).toThrow(
      new TypeError(
        'writeTexture: a row of 2 blocks of 16 bytes takes 32 bytes. bytesPerRow is 256.',
      ),
    );
  });

  it('writes the 1x1 and 2x2 levels of a 4x4 format as one block, rounded up for WebGPU', () => {
    const { rhi, t, writes } = make('bc1-rgba-unorm', [4, 4], { mipLevelCount: 3 });
    const block = new Uint8Array(8);
    rhi.writeTexture(t, block, { bytesPerRow: 8, width: 2, height: 2, mipLevel: 1 });
    rhi.writeTexture(t, block, { bytesPerRow: 8, width: 1, height: 1, mipLevel: 2 });
    expect(writes).toEqual([
      [{ texture: t, mipLevel: 1 }, block, { bytesPerRow: 8, rowsPerImage: 1 }, [4, 4, 1]],
      [{ texture: t, mipLevel: 2 }, block, { bytesPerRow: 8, rowsPerImage: 1 }, [4, 4, 1]],
    ]);
    expect(() =>
      rhi.writeTexture(t, new Uint8Array(0), { bytesPerRow: 8, width: 1, height: 1, mipLevel: 2 }),
    ).toThrow('Got 0.');
  });

  it('keeps the region check of the level before the block checks', () => {
    const { rhi, t } = make('bc1-rgba-unorm', [8, 8]);
    expect(() =>
      rhi.writeTexture(t, new Uint8Array(8), {
        bytesPerRow: 8,
        width: 4,
        height: 4,
        origin: [8, 0],
      }),
    ).toThrow('is outside level 0');
  });
});

describe('the edge of a level and the layers of a compressed texture', () => {
  it('takes a partial block at the edge of a level, also at a non-zero origin', () => {
    const { rhi, t, writes } = make('bc1-rgba-unorm', [12, 12], { mipLevelCount: 2 });
    const block = new Uint8Array(8);
    const write = (width: number, height: number) =>
      rhi.writeTexture(t, block, {
        bytesPerRow: 8,
        width,
        height,
        mipLevel: 1,
        origin: [4, 4],
      });
    write(2, 2);
    expect(writes).toEqual([
      [
        { texture: t, mipLevel: 1, origin: [4, 4, 0] },
        block,
        { bytesPerRow: 8, rowsPerImage: 1 },
        [4, 4, 1],
      ],
    ]);
    expect(() => write(1, 1)).toThrow(
      'writeTexture: a bc1-rgba-unorm texture is written in blocks of 4 × 4. The region 4, 4, 1 × 1 cuts a block.',
    );
    expect(() => write(2, 1)).toThrow('The region 4, 4, 2 × 1 cuts a block.');
  });

  it('writes layer 1 of a 2-layer texture with the layer in the origin and rowsPerImage in block rows', () => {
    const f = fake();
    const t = f.rhi.createTexture({
      size: [8, 8, 2],
      format: 'bc1-rgba-unorm',
      usage: ['sampled', 'copy-dst'],
    });
    const data = new Uint8Array(2 * 2 * 8);
    f.rhi.writeTexture(t, data, { bytesPerRow: 16, width: 8, height: 8, layer: 1 });
    expect(f.writes).toEqual([
      [{ texture: t, origin: [0, 0, 1] }, data, { bytesPerRow: 16, rowsPerImage: 2 }, [8, 8, 1]],
    ]);
  });

  it('checks the mip level, then the layer, then the region, then the blocks', () => {
    const { rhi, t } = make('bc1-rgba-unorm', [4, 4], { mipLevelCount: 3 });
    const block = new Uint8Array(8);
    const write = (region: object) =>
      rhi.writeTexture(t, block, { bytesPerRow: 8, width: 1, height: 1, ...region });
    expect(() => write({ mipLevel: 3, layer: 1, origin: [9, 9] })).toThrow(
      'writeTexture: mip level 3 is not one of the 3 levels of this texture.',
    );
    expect(() => write({ mipLevel: 2, layer: 1, origin: [9, 9] })).toThrow(
      'writeTexture: layer 1 is not one of the 1 layers of this texture.',
    );
    expect(() => write({ mipLevel: 2, origin: [1, 0] })).toThrow(
      'writeTexture: the region 1, 0, 1x1 is outside level 2, which is 1x1.',
    );
    expect(() => write({ mipLevel: 2 })).not.toThrow();
  });
});

describe('a compressed format on the tiers that do not hold it yet', () => {
  const desc = {
    size: [4, 4, 1],
    format: 'bc1-rgba-unorm',
    usage: ['sampled', 'copy-dst'],
  } as const;

  it('is refused on WebGL2 with the text "not supported yet"', () => {
    const device = webgl2Device(fakeGl().gl);
    expect(() => device.createTexture(desc)).toThrow(
      new TypeError('bc1-rgba-unorm is not supported yet on WebGL2.'),
    );
  });

  it('is refused on the CPU tier with the text "not supported yet"', () => {
    expect(() => cpuDevice().createTexture(desc)).toThrow(
      'Texture format "bc1-rgba-unorm" is not supported yet on the CPU tier.',
    );
  });
});
