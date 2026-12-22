import { describe, expect, it } from 'bun:test';
import { webgl2Device } from '../webgl2.js';
import { fakeGl } from '../webgl2-fake-gl.js';
import type { RhiTexture } from '../rhi.js';
import { COMPRESSED_FORMATS } from './formats.js';
import {
  ASTC,
  BPTC,
  COMPRESSION_EXTENSIONS,
  ETC,
  RGTC,
  S3TC,
  S3TC_SRGB,
  glCompressedOf,
} from './gl-internal-formats.js';

const held = (...names: string[]) => Object.fromEntries(names.map((n) => [n, {}]));
const ALL = held(...COMPRESSION_EXTENSIONS);
const USAGE = ['sampled', 'copy-dst'] as const;

function make(format: string, size: [number, number], extensions = ALL, extra = {}) {
  const fake = fakeGl({ extensions });
  const device = webgl2Device(fake.gl);
  const create = (): RhiTexture =>
    device.createTexture({ size: [...size, 1], format, usage: [...USAGE], ...extra });
  return { ...fake, device, create };
}

const only = (calls: string[], name: string) => calls.filter((c) => c.startsWith(`${name}(`));
const num = (n: number): string => String(n);

describe('the WebGL2 internal format of each compressed format', () => {
  it('has one internal format for each of the 52 names, and no two share one', () => {
    const internals = COMPRESSED_FORMATS.map((f) => glCompressedOf(f.name)?.internal);
    expect(internals).not.toContain(undefined);
    expect(new Set(internals).size).toBe(52);
  });

  it.each([
    ['bc1-rgba-unorm', 0x83f1, S3TC],
    ['bc1-rgba-unorm-srgb', 0x8c4d, S3TC_SRGB],
    ['bc2-rgba-unorm', 0x83f2, S3TC],
    ['bc3-rgba-unorm', 0x83f3, S3TC],
    ['bc3-rgba-unorm-srgb', 0x8c4f, S3TC_SRGB],
    ['bc4-r-unorm', 0x8dbb, RGTC],
    ['bc5-rg-snorm', 0x8dbe, RGTC],
    ['bc6h-rgb-ufloat', 0x8e8f, BPTC],
    ['bc6h-rgb-float', 0x8e8e, BPTC],
    ['bc7-rgba-unorm', 0x8e8c, BPTC],
    ['bc7-rgba-unorm-srgb', 0x8e8d, BPTC],
    ['etc2-rgb8unorm', 0x9274, ETC],
    ['etc2-rgba8unorm-srgb', 0x9279, ETC],
    ['eac-r11unorm', 0x9270, ETC],
    ['eac-rg11snorm', 0x9273, ETC],
    ['astc-4x4-unorm', 0x93b0, ASTC],
    ['astc-12x12-unorm', 0x93bd, ASTC],
    ['astc-4x4-unorm-srgb', 0x93d0, ASTC],
    ['astc-12x12-unorm-srgb', 0x93dd, ASTC],
  ])('%s is %i of the extension %s', (name, internal, extension) => {
    expect(glCompressedOf(name)).toEqual({ internal, extension });
  });

  it('asks for each extension of the family of the format', () => {
    const family = { bc: [S3TC, S3TC_SRGB, BPTC, RGTC], etc2: [ETC], astc: [ASTC] };
    for (const f of COMPRESSED_FORMATS)
      expect<unknown>(family[f.family]).toContain(glCompressedOf(f.name)?.extension);
  });
});

describe('a compressed texture on the WebGL2 RHI: make', () => {
  it('makes the storage with the internal format and the mip count', () => {
    const { create, calls } = make('bc1-rgba-unorm', [16, 8], ALL, { mipLevelCount: 3 });
    create();
    expect(only(calls, 'texStorage2D')).toEqual([`texStorage2D(TEXTURE_2D,3,${num(0x83f1)},16,8)`]);
  });

  it('enables the six extensions when the device starts', () => {
    const { create, calls } = make('bc1-rgba-unorm', [4, 4]);
    create();
    expect(only(calls, 'getExtension').map((c) => c.slice(13, -1))).toEqual(
      expect.arrayContaining(COMPRESSION_EXTENSIONS.map((e) => JSON.stringify(e))),
    );
  });

  it('refuses a format whose extension the context lacks, and takes it when present', () => {
    const missing = make('bc7-rgba-unorm', [4, 4], held(S3TC));
    expect(() => missing.create()).toThrow(
      new TypeError(
        'createTexture: bc7-rgba-unorm is not supported yet on this WebGL2 context (Rule 11.11). It needs the EXT_texture_compression_bptc extension.',
      ),
    );
    expect(only(missing.calls, 'texStorage2D')).toEqual([]);
    expect(() => make('bc7-rgba-unorm', [4, 4], held(BPTC)).create()).not.toThrow();
  });

  it('holds BC1 with S3TC alone, and refuses its sRGB form without the sRGB extension', () => {
    expect(() => make('bc1-rgba-unorm', [4, 4], held(S3TC)).create()).not.toThrow();
    expect(() => make('bc1-rgba-unorm-srgb', [4, 4], held(S3TC)).create()).toThrow(
      'It needs the WEBGL_compressed_texture_s3tc_srgb extension.',
    );
  });

  it('refuses every format on a context with no compression extension', () => {
    for (const f of COMPRESSED_FORMATS)
      expect(() => make(f.name, [120, 120], {}).create()).toThrow(
        `createTexture: ${f.name} is not supported yet on this WebGL2 context (Rule 11.11).`,
      );
  });

  it('refuses a size that is not a multiple of the block, and takes one block', () => {
    expect(() => make('bc1-rgba-unorm', [6, 4]).create()).toThrow(
      new TypeError(
        'createTexture: a bc1-rgba-unorm texture takes a size in multiples of 4 × 4. Got 6 × 4.',
      ),
    );
    expect(() => make('bc1-rgba-unorm', [4, 4]).create()).not.toThrow();
    expect(() => make('astc-8x5-unorm', [16, 10]).create()).not.toThrow();
    expect(() => make('astc-8x5-unorm', [16, 8]).create()).toThrow('multiples of 8 × 5');
  });

  it('refuses a sample count, a 3D dimension and a render usage, and takes sampled and copy-dst', () => {
    expect(() => make('etc2-rgb8unorm', [4, 4], ALL, { sampleCount: 4 }).create()).toThrow(
      'an etc2-rgb8unorm texture is sampled only. It takes no sampleCount.',
    );
    expect(() => make('etc2-rgb8unorm', [4, 4], ALL, { dimension: '3d' }).create()).toThrow(
      'It takes no dimension.',
    );
    expect(() => make('etc2-rgb8unorm', [4, 4], ALL, { usage: ['render'] }).create()).toThrow(
      'an etc2-rgb8unorm texture is sampled only. It takes no render usage.',
    );
    expect(() => make('etc2-rgb8unorm', [4, 4]).create()).not.toThrow();
  });
});

describe('a compressed texture on the WebGL2 RHI: write', () => {
  const block = (bytes: number) => new Uint8Array(Array.from({ length: bytes }, (_, i) => i + 1));

  it('writes one block with compressedTexSubImage2D and no texSubImage2D', () => {
    const { create, device, calls } = make('bc1-rgba-unorm', [8, 8]);
    const t = create();
    calls.length = 0;
    device.writeTexture(t, block(8), { bytesPerRow: 8, width: 4, height: 4, origin: [4, 4] });
    expect(only(calls, 'compressedTexSubImage2D')).toEqual([
      `compressedTexSubImage2D(TEXTURE_2D,0,4,4,4,4,${num(0x83f1)},[1,2,3,4,5,6,7,8])`,
    ]);
    expect(only(calls, 'texSubImage2D')).toEqual([]);
  });

  it('resets the unpack state before it writes, as the uncompressed path does', () => {
    const { create, device, calls } = make('bc1-rgba-unorm', [8, 8]);
    const t = create();
    calls.length = 0;
    device.writeTexture(t, block(8), { bytesPerRow: 8, width: 4, height: 4 });
    const at = calls.findIndex((c) => c.startsWith('compressedTexSubImage2D('));
    const before = calls.slice(0, at);
    expect(before).toContain('bindBuffer(PIXEL_UNPACK_BUFFER,null)');
    expect(before).toContain('pixelStorei(UNPACK_ROW_LENGTH,0)');
    expect(before).toContain('pixelStorei(UNPACK_FLIP_Y_WEBGL,false)');
  });

  it('writes a region of 2 rows of 2 blocks of an ASTC 6x6 texture at level 1', () => {
    const { create, device, calls } = make('astc-6x6-unorm', [24, 24], ALL, { mipLevelCount: 2 });
    const t = create();
    calls.length = 0;
    device.writeTexture(t, new Uint8Array(64), {
      bytesPerRow: 32,
      width: 12,
      height: 12,
      mipLevel: 1,
    });
    expect(only(calls, 'compressedTexSubImage2D')).toEqual([
      `compressedTexSubImage2D(TEXTURE_2D,1,0,0,12,12,${num(0x93b4)},[${Array(64).fill(0).join(',')}])`,
    ]);
  });

  it('writes the logical size of a level that is smaller than one block', () => {
    const { create, device, calls } = make('bc1-rgba-unorm', [4, 4], ALL, { mipLevelCount: 3 });
    const t = create();
    calls.length = 0;
    device.writeTexture(t, block(8), { bytesPerRow: 8, width: 2, height: 2, mipLevel: 1 });
    device.writeTexture(t, block(8), { bytesPerRow: 8, width: 1, height: 1, mipLevel: 2 });
    expect(only(calls, 'compressedTexSubImage2D')).toEqual([
      `compressedTexSubImage2D(TEXTURE_2D,1,0,0,2,2,${num(0x83f1)},[1,2,3,4,5,6,7,8])`,
      `compressedTexSubImage2D(TEXTURE_2D,2,0,0,1,1,${num(0x83f1)},[1,2,3,4,5,6,7,8])`,
    ]);
  });

  it('refuses an origin one texel off a block edge, and takes the edge', () => {
    const { create, device } = make('bc1-rgba-unorm', [16, 16]);
    const t = create();
    const write = (origin: [number, number]) =>
      device.writeTexture(t, block(8), { bytesPerRow: 8, width: 4, height: 4, origin });
    expect(() => write([1, 0])).toThrow(
      new TypeError(
        'writeTexture: a bc1-rgba-unorm texture is written in blocks of 4 × 4. The region 1, 0, 4 × 4 cuts a block.',
      ),
    );
    expect(() => write([4, 4])).not.toThrow();
  });

  it('refuses a size that cuts a block unless it reaches the edge of the level', () => {
    const { create, device } = make('bc1-rgba-unorm', [16, 16]);
    const t = create();
    expect(() => device.writeTexture(t, block(8), { bytesPerRow: 8, width: 3, height: 4 })).toThrow(
      'The region 0, 0, 3 × 4 cuts a block.',
    );
    expect(() =>
      device.writeTexture(t, block(16), { bytesPerRow: 16, width: 8, height: 4 }),
    ).not.toThrow();
  });

  it('refuses data one byte off, and takes the exact length', () => {
    const { create, device } = make('bc7-rgba-unorm', [8, 8]);
    const t = create();
    const write = (n: number) =>
      device.writeTexture(t, block(n), { bytesPerRow: 32, width: 8, height: 8 });
    const text = 'writeTexture: the region takes 64 bytes: 2 rows of 2 blocks of 16 bytes. Got ';
    expect(() => write(63)).toThrow(new TypeError(`${text}63.`));
    expect(() => write(65)).toThrow(new TypeError(`${text}65.`));
    expect(() => write(64)).not.toThrow();
  });

  it('refuses a bytesPerRow that is not the row of blocks', () => {
    const { create, device } = make('bc1-rgba-unorm', [8, 8]);
    const t = create();
    expect(() =>
      device.writeTexture(t, block(16), { bytesPerRow: 16, width: 8, height: 4 }),
    ).not.toThrow();
    expect(() =>
      device.writeTexture(t, block(16), { bytesPerRow: 32, width: 8, height: 4 }),
    ).toThrow('writeTexture: a row of 2 blocks of 8 bytes takes 16 bytes. bytesPerRow is 32.');
  });

  it('writes a Uint32Array view by its bytes', () => {
    const { create, device, calls } = make('bc1-rgba-unorm', [4, 4]);
    const t = create();
    calls.length = 0;
    device.writeTexture(t, new Uint32Array([0x04030201, 0x08070605]), {
      bytesPerRow: 8,
      width: 4,
      height: 4,
    });
    expect(only(calls, 'compressedTexSubImage2D')[0]).toContain('[1,2,3,4,5,6,7,8]');
  });
});

describe('a compressed texture on the WebGL2 RHI: it is not a target and not read back', () => {
  it('refuses a pass that names it as a colour attachment, and takes an uncompressed texture', () => {
    const { create, device } = make('bc1-rgba-unorm', [4, 4]);
    const compressed = create();
    const plain = device.createTexture({
      size: [4, 4, 1],
      format: 'rgba8unorm',
      usage: ['render'],
    });
    const pass = (texture: RhiTexture) =>
      device.createCommandEncoder().beginRenderPass({
        colorAttachments: [
          {
            view: device.createView(texture),
            loadOp: 'load',
            storeOp: 'store',
            clearValue: [0, 0, 0, 0],
          },
        ],
      });
    expect(() => pass(compressed)).toThrow(
      new TypeError(
        'beginRenderPass: a bc1-rgba-unorm texture is not a target. It is sampled only.',
      ),
    );
    expect(() => pass(plain)).not.toThrow();
  });

  it('refuses a compressed texture as a depth attachment, and takes a depth texture', () => {
    const { create, device } = make('bc1-rgba-unorm', [4, 4]);
    const depth = device.createTexture({
      size: [4, 4, 1],
      format: 'depth24plus',
      usage: ['render'],
    });
    const pass = (texture: RhiTexture) =>
      device.createCommandEncoder().beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: device.createView(texture),
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
          depthClearValue: 1,
        },
      });
    expect(() => pass(create())).toThrow(
      new TypeError(
        'beginRenderPass: a bc1-rgba-unorm texture is not a target. It is sampled only.',
      ),
    );
    expect(() => pass(depth)).not.toThrow();
  });

  it('gives a layered compressed texture the generic layered text of the tier', () => {
    const { device } = make('bc1-rgba-unorm', [4, 4]);
    expect(() =>
      device.createTexture({ size: [4, 4, 2], format: 'bc1-rgba-unorm', usage: ['sampled'] }),
    ).toThrow(new TypeError('A 3D or layered texture is not supported yet on the WebGL2 tier.'));
  });

  it('refuses a read-back', async () => {
    const { create, device } = make('astc-4x4-unorm', [4, 4]);
    await expect(device.readTexture(create(), 4)).rejects.toThrow(
      new TypeError(
        'readTexture: an astc-4x4-unorm texture is sampled only. It cannot be read back.',
      ),
    );
  });
});
