import { afterEach, describe, expect, expectTypeOf, it, vi } from 'bun:test';
import { kernelQueue } from '../core/resident.js';
import { COMPRESSION_EXTENSIONS } from '../rhi/compressed/gl-internal-formats.js';
import { fakeGl } from '../rhi/webgl2-fake-gl.js';
import { createDevice, type Device } from './device.js';
import { createRuntime } from './runtime.js';
import { fakeDevice } from './testing/fake-device.js';

const BC = 'texture-compression-bc';
const ETC2 = 'texture-compression-etc2';
const ASTC = 'texture-compression-astc';
const ALL_FEATURES = [BC, ETC2, ASTC];

const extensions = (...names: string[]) => Object.fromEntries(names.map((n) => [n, {}]));
const BC_EXTENSIONS = [
  'WEBGL_compressed_texture_s3tc',
  'WEBGL_compressed_texture_s3tc_srgb',
  'EXT_texture_compression_bptc',
  'EXT_texture_compression_rgtc',
];

const gpuDevice = (features: string[] = ALL_FEATURES) => {
  const fake = fakeDevice(features);
  return { fake, open: () => createDevice({ device: fake.device, subgroups: 'off' }) };
};

const glDevice = (names: readonly string[] = COMPRESSION_EXTENSIONS) => {
  const fake = fakeGl({ extensions: extensions(...names) });
  return { fake, open: () => createDevice({ device: fake.gl }) };
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('device.textureCompression', () => {
  it('has the type of the proposal', () => {
    expectTypeOf<Device['textureCompression']>().toEqualTypeOf<
      readonly ('bc' | 'etc2' | 'astc')[]
    >();
  });

  it.each([
    [[], []],
    [[BC], ['bc']],
    [[ASTC], ['astc']],
    [
      [ETC2, ASTC],
      ['etc2', 'astc'],
    ],
    [ALL_FEATURES, ['bc', 'etc2', 'astc']],
    [['texture-compression-bc-sliced-3d'], []],
  ])('on a host GPUDevice made with %j, it is %j', async (features, held) => {
    const device = await gpuDevice(features).open();
    expect<unknown>(device.textureCompression).toEqual(held);
    expect(Object.isFrozen(device.textureCompression)).toBe(true);
    await device.dispose();
  });

  it.each([
    [[], []],
    [['WEBGL_compressed_texture_etc'], ['etc2']],
    [['WEBGL_compressed_texture_astc'], ['astc']],
    [BC_EXTENSIONS, ['bc']],
    [['WEBGL_compressed_texture_s3tc'], []],
    [BC_EXTENSIONS.slice(0, 3), []],
    [COMPRESSION_EXTENSIONS, ['bc', 'etc2', 'astc']],
  ])('on a WebGL2 context with the extensions %j, it is %j', async (names, held) => {
    const device = await glDevice(names).open();
    expect<unknown>(device.textureCompression).toEqual(held);
    await device.dispose();
  });

  it('is empty on the CPU tier', async () => {
    const device = await createDevice({ prefer: ['cpu'] });
    expect(device.textureCompression).toEqual([]);
    await device.dispose();
  });

  it('is known after dispose() when it was read before', async () => {
    const device = await gpuDevice([ASTC]).open();
    expect(device.textureCompression).toEqual(['astc']);
    await device.dispose();
    expect(device.textureCompression).toEqual(['astc']);
  });
});

describe('the device the runtime requests asks for the compression features of its adapter', () => {
  const adapterOf = (offered: string[], requested: { requiredFeatures?: string[] }[]) => ({
    info: { vendor: 'x' },
    features: new Set(offered),
    limits: {},
    requestDevice: async (descriptor?: { requiredFeatures?: string[] }) => {
      requested.push(descriptor ?? {});
      return fakeDevice(descriptor?.requiredFeatures ?? []).device;
    },
  });

  it.each([
    [ALL_FEATURES, ALL_FEATURES, ['bc', 'etc2', 'astc']],
    [
      [ASTC, ETC2],
      [ETC2, ASTC],
      ['etc2', 'astc'],
    ],
    [
      [ASTC, 'texture-compression-astc-sliced-3d', 'texture-compression-bc-sliced-3d'],
      [ASTC],
      ['astc'],
    ],
    [[], [], []],
  ])('createDevice() on an adapter that offers %j asks for %j', async (offered, asked, held) => {
    const requested: { requiredFeatures?: string[] }[] = [];
    vi.stubGlobal('navigator', {
      gpu: { requestAdapter: async () => adapterOf(offered, requested) },
    });
    const device = await createDevice({ prefer: ['webgpu'], subgroups: 'off' });
    const features = (requested[0]?.requiredFeatures ?? []).filter((f) =>
      f.startsWith('texture-compression'),
    );
    expect([...features].sort()).toEqual([...asked].sort());
    expect<unknown>(device.textureCompression).toEqual(held);
    await device.dispose();
  });

  it('createRuntime() asks for the features its adapter has, beside those of its programs', async () => {
    const requested: { requiredFeatures?: string[] }[] = [];
    vi.stubGlobal('navigator', {
      gpu: { requestAdapter: async () => adapterOf([BC, ASTC, 'subgroups'], requested) },
    });
    const rt = await createRuntime({ prefer: ['webgpu'] });
    expect(requested[0]?.requiredFeatures).toEqual([BC, ASTC]);
    rt.destroy();
  });

  it('createDevice({ features }) still refuses an adapter that lacks a named feature', async () => {
    const requested: { requiredFeatures?: string[] }[] = [];
    vi.stubGlobal('navigator', {
      gpu: { requestAdapter: async () => adapterOf([BC], requested) },
    });
    await expect(
      createDevice({ prefer: ['webgpu'], features: [ASTC], subgroups: 'off' }),
    ).rejects.toThrow('no tier of prefer opened');
    expect(requested).toEqual([]);
  });
});

const TIERS = {
  webgpu: () => gpuDevice(),
  webgl2: () => glDevice(),
} as const;

describe.each(Object.entries(TIERS))('device.texture() of a compressed format on %s', (_, tier) => {
  it('makes a texture of each family that the device holds, sampled and copy-dst only', async () => {
    const { open } = tier();
    const device = await open();
    for (const format of ['bc7-rgba-unorm', 'etc2-rgb8unorm', 'astc-8x8-unorm-srgb']) {
      const t = device.texture({ size: [16, 16], format });
      expect([t.format, t.width, t.height, t.mipLevelCount]).toEqual([format, 16, 16, 1]);
    }
    expect(
      device.texture({ size: [16, 16], format: 'bc1-rgba-unorm', mipLevelCount: 3 }),
    ).toMatchObject({
      mipLevelCount: 3,
    });
    await device.dispose();
  });

  it('refuses a size that is not a multiple of the block, and takes the multiple', async () => {
    const device = await tier().open();
    expect(() => device.texture({ size: [6, 4], format: 'bc1-rgba-unorm' })).toThrow(
      new TypeError(
        'texture(): a bc1-rgba-unorm texture takes a size in multiples of 4 × 4. Got 6 × 4.',
      ),
    );
    expect(() => device.texture({ size: [8, 4], format: 'bc1-rgba-unorm' })).not.toThrow();
    expect(() => device.texture({ size: [12, 8], format: 'astc-8x8-unorm' })).toThrow(
      new TypeError(
        'texture(): an astc-8x8-unorm texture takes a size in multiples of 8 × 8. Got 12 × 8.',
      ),
    );
    expect(() => device.texture({ size: [16, 8], format: 'astc-8x8-unorm' })).not.toThrow();
    await device.dispose();
  });

  it.each([
    ['storage', { storage: true }, { storage: false }],
    ['sampleCount', { sampleCount: 4 }, { sampleCount: 1 }],
    ['dimension', { dimension: '3d' as const }, { dimension: '2d' as const }],
  ])('refuses %s, and takes its default', async (key, refused, taken) => {
    const device = await tier().open();
    expect(() => device.texture({ size: [8, 8], format: 'etc2-rgb8unorm', ...refused })).toThrow(
      new TypeError(`texture(): an etc2-rgb8unorm texture is sampled only. It takes no ${key}.`),
    );
    expect(() =>
      device.texture({ size: [8, 8], format: 'etc2-rgb8unorm', ...taken }),
    ).not.toThrow();
    await device.dispose();
  });

  it('refuses the size before the use', async () => {
    const device = await tier().open();
    expect(() => device.texture({ size: [6, 4], format: 'bc1-rgba-unorm', storage: true })).toThrow(
      'takes a size in multiples of 4 × 4. Got 6 × 4.',
    );
    await device.dispose();
  });

  it('refuses read() and readFloats() with the text of an uncopyable format', async () => {
    const device = await tier().open();
    const t = device.texture({ size: [8, 8], format: 'bc1-rgba-unorm' });
    const text =
      'cannot copy a bc1-rgba-unorm texture back; it copies every uncompressed colour format and depth32float.';
    await expect(t.read()).rejects.toThrow(`read() ${text}`);
    await expect(t.readFloats()).rejects.toThrow(`readFloats() ${text}`);
    await device.dispose();
  });

  it('refuses the texture as a target of a pass, and takes an uncompressed one', async () => {
    const device = await tier().open();
    const t = device.texture({ size: [8, 8], format: 'bc1-rgba-unorm' });
    expect(() => device.frame().pass({ color: [t] }, () => {})).toThrow(
      'pass(): a bc1-rgba-unorm texture is not a target. It is sampled only.',
    );
    await device.dispose();
  });
});

describe('device.texture() of a compressed format on a device that lacks the family', () => {
  it('names the families that a WebGPU device holds', async () => {
    const both = await gpuDevice([BC, ASTC]).open();
    expect(() => both.texture({ size: [8, 8], format: 'etc2-rgb8unorm' })).toThrow(
      new TypeError(
        'texture(): etc2-rgb8unorm is not supported yet on this device (Rule 11.11). It holds bc and astc.',
      ),
    );
    expect(() => both.texture({ size: [8, 8], format: 'astc-4x4-unorm' })).not.toThrow();
    const one = await gpuDevice([BC]).open();
    expect(() => one.texture({ size: [8, 8], format: 'astc-4x4-unorm' })).toThrow('It holds bc.');
    const three = await gpuDevice(ALL_FEATURES).open();
    expect(three.textureCompression).toEqual(['bc', 'etc2', 'astc']);
    const none = await gpuDevice([]).open();
    expect(() => none.texture({ size: [8, 8], format: 'bc1-rgba-unorm' })).toThrow(
      new TypeError(
        'texture(): bc1-rgba-unorm is not supported yet on this device (Rule 11.11). It holds no compressed format.',
      ),
    );
    expect(() => none.texture({ size: [8, 8], format: 'rgba8unorm' })).not.toThrow();
  });

  it('gives the text of the CPU tier, and keeps its uncompressed textures', async () => {
    const cpu = await createDevice({ prefer: ['cpu'] });
    expect(() => cpu.texture({ size: [8, 8], format: 'astc-4x4-unorm' })).toThrow(
      new TypeError(
        'texture(): astc-4x4-unorm is not supported yet on this device (Rule 11.11). It holds no compressed format.',
      ),
    );
    expect(() => cpu.texture({ size: [8, 8], format: 'r32float' })).not.toThrow();
    await cpu.dispose();
  });

  it('gives the text of a WebGL2 context that lacks the extension, and takes the one it has', async () => {
    const gl = await glDevice(['WEBGL_compressed_texture_etc']).open();
    expect(() => gl.texture({ size: [8, 8], format: 'bc7-rgba-unorm' })).toThrow(
      new TypeError(
        'texture(): bc7-rgba-unorm is not supported yet on this device (Rule 11.11). It holds etc2.',
      ),
    );
    expect(() => gl.texture({ size: [8, 8], format: 'etc2-rgb8unorm' })).not.toThrow();
    const bare = await glDevice([]).open();
    expect(() => bare.texture({ size: [8, 8], format: 'etc2-rgb8unorm' })).toThrow(
      'It holds no compressed format.',
    );
  });

  it('takes BC1 to BC3 on a WebGL2 context that holds S3TC only, and names them in the refusal', async () => {
    const gl = await glDevice(['WEBGL_compressed_texture_s3tc']).open();
    expect(gl.textureCompression).toEqual([]);
    for (const f of ['bc1-rgba-unorm', 'bc2-rgba-unorm', 'bc3-rgba-unorm'])
      expect(() => gl.texture({ size: [8, 8], format: f })).not.toThrow();
    const held = 'part of bc (bc1-rgba-unorm, bc2-rgba-unorm, bc3-rgba-unorm)';
    for (const f of ['bc1-rgba-unorm-srgb', 'bc7-rgba-unorm'])
      expect(() => gl.texture({ size: [8, 8], format: f })).toThrow(
        new TypeError(
          `texture(): ${f} is not supported yet on this device (Rule 11.11). It holds ${held}.`,
        ),
      );
  });

  it('names a whole family and a part of BC together', async () => {
    const gl = await glDevice([
      'WEBGL_compressed_texture_s3tc',
      'WEBGL_compressed_texture_etc',
    ]).open();
    expect(() => gl.texture({ size: [8, 8], format: 'astc-4x4-unorm' })).toThrow(
      'It holds etc2 and part of bc (bc1-rgba-unorm, bc2-rgba-unorm, bc3-rgba-unorm).',
    );
  });
});

describe('a program runtime does not make a compressed texture', () => {
  const text = (format: string, article = 'a') =>
    `texture(): ${article} ${format} texture is not supported yet on a program runtime (Rule 11.11). device.texture() makes it.`;

  it('refuses it on a WebGPU runtime and takes an uncompressed texture', async () => {
    const rt = await createRuntime({ device: fakeDevice(ALL_FEATURES).device });
    expect(() => rt.texture({ size: [8, 8], format: 'bc1-rgba-unorm' })).toThrow(
      new TypeError(text('bc1-rgba-unorm')),
    );
    expect(() => rt.texture({ size: [8, 8], format: 'astc-4x4-unorm' })).toThrow(
      new TypeError(text('astc-4x4-unorm', 'an')),
    );
    expect(() => rt.texture({ size: [8, 8], format: 'rgba8unorm' })).not.toThrow();
  });

  it('refuses it on a WebGL2 runtime and takes an uncompressed texture', async () => {
    const rt = await createRuntime({ device: glDevice().fake.gl });
    expect(() => rt.texture({ size: [8, 8], format: 'etc2-rgb8unorm' })).toThrow(
      new TypeError(text('etc2-rgb8unorm', 'an')),
    );
    expect(() => rt.texture({ size: [8, 8], format: 'rgba8unorm' })).not.toThrow();
  });
});

describe('texture.write() of blocks on WebGPU', () => {
  const open = async () => {
    const { fake, open } = gpuDevice();
    const device = await open();
    return { fake, device };
  };
  const bytes = (n: number) => new Uint8Array(n);

  it('writes whole blocks with bytesPerRow of the row of blocks', async () => {
    const { fake, device } = await open();
    const t = device.texture({ size: [8, 8], format: 'bc1-rgba-unorm' });
    t.write(bytes(32));
    await kernelQueue.idle();
    expect(fake.textureWrites.map(({ bytes, layout, size }) => ({ bytes, layout, size }))).toEqual([
      { bytes: 32, layout: { bytesPerRow: 16, rowsPerImage: 2 }, size: [8, 8, 1] },
    ]);
  });

  it('writes one level through mipLevel, and a region of blocks through origin and size', async () => {
    const { fake, device } = await open();
    const t = device.texture({ size: [16, 16], format: 'astc-8x8-unorm', mipLevelCount: 2 });
    t.write(bytes(64));
    t.write(bytes(16), { mipLevel: 1 });
    t.write(bytes(16), { origin: [8, 0], size: [8, 8] });
    t.write(bytes(32), { mipLevel: 0, origin: [0, 8], size: [16, 8] });
    expect(
      fake.textureWrites.map(({ destination, bytes, layout, size }) => [
        destination,
        bytes,
        layout,
        size,
      ]),
    ).toEqual([
      [expect.objectContaining({}), 64, { bytesPerRow: 32, rowsPerImage: 2 }, [16, 16, 1]],
      [
        expect.objectContaining({ mipLevel: 1 }),
        16,
        { bytesPerRow: 16, rowsPerImage: 1 },
        [8, 8, 1],
      ],
      [
        expect.objectContaining({ origin: [8, 0, 0] }),
        16,
        { bytesPerRow: 16, rowsPerImage: 1 },
        [8, 8, 1],
      ],
      [
        expect.objectContaining({ origin: [0, 8, 0] }),
        32,
        { bytesPerRow: 32, rowsPerImage: 1 },
        [16, 8, 1],
      ],
    ]);
  });

  it('writes a level of 2 × 2 and of 1 × 1 of a 4 × 4 format as one block', async () => {
    const { fake, device } = await open();
    const t = device.texture({ size: [8, 8], format: 'bc1-rgba-unorm', mipLevelCount: 4 });
    t.write(bytes(8), { mipLevel: 2 });
    t.write(bytes(8), { mipLevel: 3 });
    expect(fake.textureWrites.map((w) => [w.layout, w.size])).toEqual([
      [{ bytesPerRow: 8, rowsPerImage: 1 }, [4, 4, 1]],
      [{ bytesPerRow: 8, rowsPerImage: 1 }, [4, 4, 1]],
    ]);
  });

  it('refuses a region that cuts a block, and takes one block more or less', async () => {
    const { device } = await open();
    const t = device.texture({ size: [16, 16], format: 'bc1-rgba-unorm' });
    expect(() => t.write(bytes(8), { origin: [1, 0], size: [4, 4] })).toThrow(
      new TypeError(
        'write(): a bc1-rgba-unorm texture is written in blocks of 4 × 4. The region 1, 0, 4 × 4 cuts a block.',
      ),
    );
    expect(() => t.write(bytes(8), { origin: [4, 4], size: [4, 4] })).not.toThrow();
    expect(() => t.write(bytes(8), { origin: [0, 0], size: [3, 4] })).toThrow(
      'The region 0, 0, 3 × 4 cuts a block.',
    );
    expect(() => t.write(bytes(8), { origin: [0, 0], size: [4, 4] })).not.toThrow();
    expect(() => t.write(bytes(8), { origin: [0, 2], size: [4, 4] })).toThrow(
      'The region 0, 2, 4 × 4 cuts a block.',
    );
  });

  it('takes a region that reaches the edge of a level that is not a multiple of the block', async () => {
    const { device } = await open();
    const t = device.texture({ size: [12, 12], format: 'bc1-rgba-unorm', mipLevelCount: 2 });
    expect(() => t.write(bytes(8), { mipLevel: 1, origin: [4, 4], size: [2, 2] })).not.toThrow();
    expect(() => t.write(bytes(8), { mipLevel: 1, origin: [4, 4], size: [1, 1] })).toThrow(
      'The region 4, 4, 1 × 1 cuts a block.',
    );
  });

  it('refuses data of another length, and takes the length', async () => {
    const { device } = await open();
    const t = device.texture({ size: [8, 8], format: 'bc1-rgba-unorm' });
    const text = (n: number) =>
      `write(): the region takes 32 bytes: 2 rows of 2 blocks of 8 bytes. Got ${n}.`;
    expect(() => t.write(bytes(31))).toThrow(new TypeError(text(31)));
    expect(() => t.write(bytes(33))).toThrow(new TypeError(text(33)));
    expect(() => t.write(bytes(32))).not.toThrow();
  });

  it('keeps the checks of change 0050 for the level and the layer first', async () => {
    const { device } = await open();
    const t = device.texture({ size: [8, 8], format: 'bc1-rgba-unorm' });
    expect(() => t.write(bytes(32), { mipLevel: 1 })).toThrow(
      'write(): mipLevel 1 is not a whole number from 0 to 0. This texture has 1 mip level.',
    );
    expect(() => t.write(bytes(1), { layer: 1 })).toThrow(
      'write(): layer 1 is not a whole number from 0 to 0. This texture has 1 layer.',
    );
  });
});

describe('texture.write() of blocks on WebGL2', () => {
  const bytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => i + 1);
  const writes = (fake: ReturnType<typeof fakeGl>) => fake.of('compressedTexSubImage2D');
  const open = async () => {
    const { fake, open } = glDevice();
    const device = await open();
    return { fake, device };
  };

  it('writes whole blocks, a level and a region with compressedTexSubImage2D', async () => {
    const { fake, device } = await open();
    const t = device.texture({ size: [16, 16], format: 'astc-8x8-unorm', mipLevelCount: 2 });
    fake.calls.length = 0;
    t.write(bytes(64));
    t.write(bytes(16), { mipLevel: 1 });
    t.write(bytes(16), { origin: [8, 8], size: [8, 8] });
    await kernelQueue.idle();
    const internal = String(0x93b0 + 7);
    expect(writes(fake)).toEqual([
      `compressedTexSubImage2D(TEXTURE_2D,0,0,0,16,16,${internal},[${Array.from(bytes(64)).join(',')}])`,
      `compressedTexSubImage2D(TEXTURE_2D,1,0,0,8,8,${internal},[${Array.from(bytes(16)).join(',')}])`,
      `compressedTexSubImage2D(TEXTURE_2D,0,8,8,8,8,${internal},[${Array.from(bytes(16)).join(',')}])`,
    ]);
  });

  it('refuses a cut block and a length, with the texts of WebGPU', async () => {
    const { device } = await open();
    const t = device.texture({ size: [16, 16], format: 'bc1-rgba-unorm' });
    expect(() => t.write(bytes(8), { origin: [1, 0], size: [4, 4] })).toThrow(
      'write(): a bc1-rgba-unorm texture is written in blocks of 4 × 4. The region 1, 0, 4 × 4 cuts a block.',
    );
    expect(() => t.write(bytes(7), { origin: [4, 0], size: [4, 4] })).toThrow(
      'write(): the region takes 8 bytes: 1 rows of 1 blocks of 8 bytes. Got 7.',
    );
    expect(() => t.write(bytes(8), { origin: [4, 0], size: [4, 4] })).not.toThrow();
  });

  it('writes a snorm compressed format, which the uncompressed path refuses', async () => {
    const { fake, device } = await open();
    const t = device.texture({ size: [8, 8], format: 'bc4-r-snorm' });
    fake.calls.length = 0;
    t.write(bytes(32));
    await kernelQueue.idle();
    expect(writes(fake)).toHaveLength(1);
  });
});
