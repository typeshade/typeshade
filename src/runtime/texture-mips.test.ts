// Verifies: Rule 11.11, Rule 12.5.

import { describe, expect, expectTypeOf, it } from 'vitest';
import { CPU_MEMORY, type HasCpuMemory } from '../core/cpu-texture.js';
import { recordingRhi } from '../rhi/recording-rhi.js';
import { fakeGl } from '../rhi/webgl2-fake-gl.js';
import type { Texture as RootTexture, TextureView as RootView } from '../runtime.js';
import { createDevice } from './device.js';
import { kernelOnlyTexture } from './device/texture-options.js';
import { oneMip } from '../core/one-mip.js';
import { boundResource } from './bound-resource.js';
import { textureOf } from './gl-draw/draw-handles.js';
import { storageOf } from './gl/binding-values.js';
import { GlDrawing } from './gl-draw/drawing.js';
import { GlSamplerImpl } from './gl-draw/sampler.js';
import { GlTextureImpl } from './gl-draw/texture.js';
import { SamplerImpl, TextureImpl, type Texture, type TextureOptions } from './resources.js';
import { fakeDevice } from './testing/fake-device.js';

const BASE = { size: [8, 8], format: 'rgba8unorm' } as const;

const TEXTURE_REFUSALS: readonly (readonly [string, object, string])[] = [
  [
    'a word',
    { mipLevelCount: 'full' },
    'device.texture() takes mipLevelCount as a whole number of 1 or more; got the string "full".',
  ],
  [
    'zero',
    { mipLevelCount: 0 },
    'device.texture() takes mipLevelCount as a whole number of 1 or more; got 0.',
  ],
  [
    'a fraction',
    { mipLevelCount: 1.5 },
    'device.texture() takes mipLevelCount as a whole number of 1 or more; got 1.5.',
  ],
  [
    'more than the size holds',
    { mipLevelCount: 5 },
    'device.texture(): mipLevelCount 5 is more than a 8 × 8 texture holds; it holds 4 mip levels at most.',
  ],
];

describe('mipLevelCount of device.texture() on the WebGPU tier', () => {
  const make = (extra: object, rec = recordingRhi()) =>
    new TextureImpl(rec.rhi, { ...BASE, ...extra } as TextureOptions);

  it('is 1 when omitted, and the RHI gets the count that was given', () => {
    const rec = recordingRhi();
    expect(make({}, rec).mipLevelCount).toBe(1);
    expect(make({ mipLevelCount: 4 }, rec).mipLevelCount).toBe(4);
    expect(rec.textureDescs.map((d) => d.mipLevelCount)).toEqual([1, 4]);
  });

  it('holds the last level of a rectangle by its longer side', () => {
    expect(make({ size: [5, 100], mipLevelCount: 7 }).mipLevelCount).toBe(7);
    expect(() => make({ size: [5, 100], mipLevelCount: 8 })).toThrow(
      'device.texture(): mipLevelCount 8 is more than a 5 × 100 texture holds; it holds 7 mip levels at most.',
    );
  });

  it.each(TEXTURE_REFUSALS)('refuses %s', (_name, extra, text) => {
    const rec = recordingRhi();
    expect(() => make(extra, rec)).toThrow(new TypeError(text));
    expect(rec.textures).toEqual([]);
  });

  it('refuses a multisampled, a layered and a 3D texture with more than one level', () => {
    expect(() => make({ sampleCount: 4, mipLevelCount: 2 })).toThrow(
      new TypeError(
        'device.texture(): a multisampled texture has one mip level; got mipLevelCount 2.',
      ),
    );
    const layered =
      'device.texture(): mipLevelCount 2 on a layered or 3D texture is not supported yet (Rule 11.11); a 2D texture of one layer takes more than one mip level.';
    expect(() => make({ size: [8, 8, 2], mipLevelCount: 2 })).toThrow(new TypeError(layered));
    expect(() => make({ size: [8, 8, 8], dimension: '3d', mipLevelCount: 2 })).toThrow(
      new TypeError(layered),
    );
    expect(make({ size: [8, 8, 2], mipLevelCount: 1 }).mipLevelCount).toBe(1);
  });

  it('keeps its count through resize(), and refuses a size that holds fewer levels', () => {
    const rec = recordingRhi();
    const t = make({ mipLevelCount: 4 }, rec);
    t.resize(16, 16);
    expect(rec.textureDescs.map((d) => d.mipLevelCount)).toEqual([4, 4]);
    expect(t.mipLevelCount).toBe(4);
    expect(() => t.resize(4, 4)).toThrow(
      new TypeError(
        'resize(): a 4 × 4 texture holds 3 mip levels at most, and this texture has 4; make a new texture with a smaller mipLevelCount.',
      ),
    );
    expect([t.width, t.height]).toEqual([16, 16]);
  });

  it('refuses a level past the count in read(), readFloats() and write()', async () => {
    const t = make({ mipLevelCount: 2 });
    const text = (call: string) =>
      `${call}(): mipLevel 2 is not a whole number from 0 to 1. This texture has 2 mip levels.`;
    await expect(t.read({ mipLevel: 2 })).rejects.toThrow(new TypeError(text('read')));
    await expect(t.readFloats({ mipLevel: 2 })).rejects.toThrow(new TypeError(text('readFloats')));
    expect(() => t.write(new Uint8Array(4), { mipLevel: 2 })).toThrow(new TypeError(text('write')));
  });

  it('writes and reads a level of the texture that it made', async () => {
    const rec = recordingRhi();
    const t = make({ mipLevelCount: 4 }, rec);
    t.write(new Uint8Array(2 * 2 * 4), { mipLevel: 2 });
    await t.read({ mipLevel: 3 });
    expect(rec.textureWrites.map((w) => w.mipLevel)).toEqual([2]);
    expect(rec.reads.map((r) => r.mipLevel)).toEqual([3]);
  });
});

describe('mipLevelCount of device.texture() on the WebGL2 tier', () => {
  const make = (extra: object, rec = recordingRhi()) =>
    new GlTextureImpl(new GlDrawing(rec.rhi), { ...BASE, ...extra } as TextureOptions);

  it('is 1 when omitted, and the RHI gets the count that was given', () => {
    const rec = recordingRhi();
    expect(make({}, rec).mipLevelCount).toBe(1);
    expect(make({ mipLevelCount: 4 }, rec).mipLevelCount).toBe(4);
    expect(rec.textureDescs.map((d) => d.mipLevelCount)).toEqual([1, 4]);
  });

  it.each(TEXTURE_REFUSALS)('refuses %s', (_name, extra, text) => {
    const rec = recordingRhi();
    expect(() => make(extra, rec)).toThrow(new TypeError(text));
    expect(rec.textures).toEqual([]);
  });

  it('keeps its count through resize(), and refuses a size that holds fewer levels', () => {
    const rec = recordingRhi();
    const t = make({ mipLevelCount: 4 }, rec);
    t.resize(16, 16);
    expect(rec.textureDescs.map((d) => d.mipLevelCount)).toEqual([4, 4]);
    expect(() => t.resize(4, 4)).toThrow(
      new TypeError(
        'resize(): a 4 × 4 texture holds 3 mip levels at most, and this texture has 4; make a new texture with a smaller mipLevelCount.',
      ),
    );
    expect([t.width, t.height]).toEqual([16, 16]);
  });

  it('refuses a level past the count in read() and write()', async () => {
    const t = make({ mipLevelCount: 2 });
    await expect(t.read({ mipLevel: 2 })).rejects.toThrow(
      new TypeError(
        'read(): mipLevel 2 is not a whole number from 0 to 1. This texture has 2 mip levels.',
      ),
    );
    expect(() => t.write(new Uint8Array(4), { mipLevel: 2 })).toThrow(
      new TypeError(
        'write(): mipLevel 2 is not a whole number from 0 to 1. This texture has 2 mip levels.',
      ),
    );
  });

  it('is kernel memory with every level of a texture that is not square', async () => {
    const rec = recordingRhi();
    const t = new GlTextureImpl(new GlDrawing(rec.rhi), {
      size: [8, 4],
      format: 'rgba8unorm',
      mipLevelCount: 4,
    });
    const sizes = [
      [8, 4],
      [4, 2],
      [2, 1],
      [1, 1],
    ];
    const { texture, flush } = await (t as unknown as HasCpuMemory)[CPU_MEMORY]();
    expect(texture.levels).toBe(4);
    expect(texture.texels.length).toBe((32 + 8 + 2 + 1) * 4);
    expect(rec.reads.map((r) => r.mipLevel)).toEqual([0, 1, 2, 3]);
    let at = 0;
    const starts: number[] = [];
    for (const [w, h] of sizes) {
      starts.push(at);
      texture.texels.fill(starts.length * 10, at, at + w! * h! * 4);
      at += w! * h! * 4;
    }
    await flush();
    expect(
      rec.textureWrites.map((w) => [
        w.mipLevel,
        w.region.width,
        w.region.height,
        w.bytes.byteLength,
        w.bytes[0],
        w.bytes[w.bytes.byteLength - 1],
      ]),
    ).toEqual([
      [0, 8, 4, 128, 10, 10],
      [1, 4, 2, 32, 20, 20],
      [2, 2, 1, 8, 30, 30],
      [3, 1, 1, 4, 40, 40],
    ]);
  });
});

describe('mipLevelCount of device.texture() on the CPU tier', () => {
  it('makes the levels, writes and reads one level, and refuses what the others do', async () => {
    const device = await createDevice({ prefer: ['cpu'] });
    try {
      const t = device.texture({ size: [8, 8], format: 'rgba8unorm', mipLevelCount: 4 });
      expect(t.mipLevelCount).toBe(4);
      t.write(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]), {
        mipLevel: 2,
      });
      expect([...(await t.read({ mipLevel: 2 }))]).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
      ]);
      expect([...(await t.read({ mipLevel: 3 }))]).toEqual([0, 0, 0, 0]);
      await expect(t.read({ mipLevel: 4 })).rejects.toThrow(
        new TypeError(
          'read(): mipLevel 4 is not a whole number from 0 to 3. This texture has 4 mip levels.',
        ),
      );
      expect(() =>
        device.texture({ size: [8, 8], format: 'rgba8unorm', mipLevelCount: 5 }),
      ).toThrow(new TypeError(TEXTURE_REFUSALS[3]![2]));
      expect(() => t.resize(2, 2)).toThrow(
        new TypeError(
          'resize(): a 2 × 2 texture holds 2 mip levels at most, and this texture has 4; make a new texture with a smaller mipLevelCount.',
        ),
      );
    } finally {
      await device.dispose();
    }
  });
});

describe('a kernel-only texture takes mipLevelCount too', () => {
  it('has the members of Texture on the CPU tier: mipLevelCount and view()', async () => {
    const device = await createDevice({ prefer: ['cpu'] });
    try {
      const t = device.texture({ size: [8, 8], format: 'rgba8snorm', mipLevelCount: 4 });
      expect(t.mipLevelCount).toBe(4);
      expect(t.view({ baseMipLevel: 1 })).toEqual({
        texture: t,
        baseMipLevel: 1,
        mipLevelCount: 3,
      });
      expect(() => t.view({ baseMipLevel: 4 })).toThrow(
        new TypeError(
          'view(): baseMipLevel 4 is not a whole number from 0 to 3. This texture has 4 mip levels.',
        ),
      );
      const one = device.texture({ size: [8, 8], format: 'rgba8snorm' });
      expect(one.mipLevelCount).toBe(1);
      expect(one.view()).toMatchObject({ baseMipLevel: 0, mipLevelCount: 1 });
    } finally {
      await device.dispose();
    }
  });

  it('holds the levels in kernel memory, and refuses a count it cannot hold', () => {
    const made = kernelOnlyTexture('device.texture()', 'cpu', {
      size: [8, 8],
      format: 'rgba8snorm',
      mipLevelCount: 4,
    });
    expect(made?.levels).toBe(4);
    expect(() =>
      kernelOnlyTexture('device.texture()', 'cpu', {
        size: [8, 8],
        format: 'rgba8snorm',
        mipLevelCount: 5,
      }),
    ).toThrow(new TypeError(TEXTURE_REFUSALS[3]![2]));
  });
});

describe('Texture.view() of a texture of several levels', () => {
  const tiers: readonly (readonly [string, () => Texture])[] = [
    ['WebGPU', () => new TextureImpl(recordingRhi().rhi, { ...BASE, mipLevelCount: 4 })],
    [
      'WebGL2',
      () => new GlTextureImpl(new GlDrawing(recordingRhi().rhi), { ...BASE, mipLevelCount: 4 }),
    ],
  ];

  it.each(tiers)('names the range, with every level for no options, on %s', (_tier, make) => {
    const t = make();
    expect(t.view()).toEqual({ texture: t, baseMipLevel: 0, mipLevelCount: 4 });
    expect(t.view({ baseMipLevel: 1 })).toEqual({ texture: t, baseMipLevel: 1, mipLevelCount: 3 });
    expect(t.view({ baseMipLevel: 2, mipLevelCount: 1 })).toMatchObject({
      baseMipLevel: 2,
      mipLevelCount: 1,
    });
    expect(t.view({ mipLevelCount: 4 }).mipLevelCount).toBe(4);
    expect(t.view().texture).toBe(t);
  });

  it.each(tiers)('refuses a range that the texture does not hold, on %s', (_tier, make) => {
    const t = make();
    const base = (v: string) =>
      `view(): baseMipLevel ${v} is not a whole number from 0 to 3. This texture has 4 mip levels.`;
    const count = (b: number, v: string) =>
      `view(): mipLevelCount ${v} is not a whole number of 1 or more that fits from baseMipLevel ${b}. This texture has 4 mip levels.`;
    expect(() => t.view({ baseMipLevel: 4 })).toThrow(new TypeError(base('4')));
    expect(() => t.view({ baseMipLevel: -1 })).toThrow(new TypeError(base('-1')));
    expect(() => t.view({ baseMipLevel: 0.5 })).toThrow(new TypeError(base('0.5')));
    expect(() => t.view({ mipLevelCount: 0 })).toThrow(new TypeError(count(0, '0')));
    expect(() => t.view({ mipLevelCount: 5 })).toThrow(new TypeError(count(0, '5')));
    expect(() => t.view({ baseMipLevel: 3, mipLevelCount: 2 })).toThrow(
      new TypeError(count(3, '2')),
    );
    expect(() => t.view({ mipLevelCount: 'full' } as never)).toThrow(
      new TypeError(count(0, 'the string "full"')),
    );
    expect(() => t.view({ baseMipLeve: 1 } as never)).toThrow(
      new TypeError(
        'view() sets baseMipLeve, which the view options does not take; the view options takes the keys baseMipLevel and mipLevelCount.',
      ),
    );
  });

  it('a texture of one level has one view', () => {
    const t = new TextureImpl(recordingRhi().rhi, BASE);
    expect(t.view()).toMatchObject({ baseMipLevel: 0, mipLevelCount: 1 });
    expect(() => t.view({ baseMipLevel: 1 })).toThrow(
      'view(): baseMipLevel 1 is not a whole number from 0 to 0. This texture has 1 mip level.',
    );
  });
});

const VIEW_PASS =
  'pass(): colour target 0 takes a Texture; a TextureView is not supported yet as a binding or a pass target (Rule 11.11). Pass the Texture itself.';

describe('a TextureView is refused where M3 has not made it work', () => {
  it('as a colour target and a depth target on the WebGPU tier', async () => {
    const fake = fakeDevice();
    Object.assign(fake.device, {
      createTexture: (d: { size: number[]; format: string; mipLevelCount?: number }) => ({
        width: d.size[0],
        height: d.size[1],
        format: d.format,
        mipLevelCount: d.mipLevelCount ?? 1,
        createView: () => ({}),
        destroy() {},
      }),
    });
    const device = await createDevice({ device: fake.device });
    try {
      const t = device.texture({ ...BASE, mipLevelCount: 4 });
      const frame = device.frame();
      expect(() => frame.pass({ color: [t.view()] } as never, () => undefined)).toThrow(
        new TypeError(VIEW_PASS),
      );
      expect(() => frame.pass({ color: [{ target: t.view() }] } as never, () => undefined)).toThrow(
        new TypeError(VIEW_PASS),
      );
      expect(() => frame.pass({ color: [], depth: t.view() } as never, () => undefined)).toThrow(
        new TypeError(
          'pass(): the depth target takes a Texture; a TextureView is not supported yet as a binding or a pass target (Rule 11.11). Pass the Texture itself.',
        ),
      );
    } finally {
      await device.dispose();
    }
  });

  it('as a colour target on the WebGL2 tier', async () => {
    const { gl } = fakeGl();
    const device = await createDevice({ device: gl });
    try {
      const t = device.texture({ ...BASE, mipLevelCount: 4 });
      const frame = device.frame();
      expect(() => frame.pass({ color: [t.view()] } as never, () => undefined)).toThrow(
        new TypeError(VIEW_PASS),
      );
    } finally {
      await device.dispose();
    }
  });
});

describe('a TextureView is refused as a binding', () => {
  const text = (where: string) =>
    `${where} takes a Texture; a TextureView is not supported yet as a binding or a pass target (Rule 11.11). Pass the Texture itself.`;

  it('on the WebGPU tier', () => {
    const t = new TextureImpl(recordingRhi().rhi, { ...BASE, mipLevelCount: 4 });
    expect(() => boundResource(t.view(), 'Binding tex', { resource: {} } as never)).toThrow(
      new TypeError(text('Binding tex')),
    );
    expect(boundResource(t, 'Binding tex', { resource: {} } as never)).toHaveProperty('view');
    expect(boundResource({}, 'Binding tex', { resource: {} } as never)).toBeUndefined();
  });

  it('on the WebGL2 tier, as a sampled texture and as a storage texture', () => {
    const rec = recordingRhi();
    const t = new GlTextureImpl(new GlDrawing(rec.rhi), { ...BASE, mipLevelCount: 4 });
    expect(() => textureOf(rec.rhi, t.view(), 'Binding tex')).toThrow(
      new TypeError(text('Binding tex')),
    );
    expect(textureOf(rec.rhi, t, 'Binding tex')).toBe(t.handle);
    const binding = { resource: { textureDim: '2d', storageFormat: 'rgba8unorm' } } as never;
    expect(() => storageOf(t.view(), binding, 'Binding dst')).toThrow(
      new TypeError(text('Binding dst')),
    );
  });
});

const MULTI = (where: string) =>
  `${where} takes a texture of one mip level; a Texture of 4 mip levels is not supported yet as a pass target or a storage binding (Rule 11.11). Change 0177 makes view({ baseMipLevel, mipLevelCount: 1 }) one.`;

describe('a Texture of several levels is refused as a pass target and as a storage binding (Decision 6)', () => {
  const noop = () => undefined;

  it('as a colour and a depth target on the WebGPU tier', async () => {
    const fake = fakeDevice();
    Object.assign(fake.device, {
      createTexture: (d: { size: number[]; format: string; mipLevelCount?: number }) => ({
        width: d.size[0],
        height: d.size[1],
        format: d.format,
        mipLevelCount: d.mipLevelCount ?? 1,
        createView: () => ({}),
        destroy() {},
      }),
    });
    const device = await createDevice({ device: fake.device });
    try {
      const t = device.texture({ ...BASE, mipLevelCount: 4 });
      const frame = device.frame();
      expect(() => frame.pass({ color: [t] }, noop)).toThrow(
        new TypeError(MULTI('pass(): colour target 0')),
      );
      expect(() => frame.pass({ color: [{ target: t }] }, noop)).toThrow(
        new TypeError(MULTI('pass(): colour target 0')),
      );
      expect(() => frame.pass({ color: [], depth: t }, noop)).toThrow(
        new TypeError(MULTI('pass(): the depth target')),
      );
      const one = device.texture(BASE);
      expect(() => frame.pass({ color: [one] }, noop)).not.toThrow();
    } finally {
      await device.dispose();
    }
  });

  it('as a colour target on the WebGL2 tier', async () => {
    const { gl } = fakeGl();
    const device = await createDevice({ device: gl });
    try {
      const t = device.texture({ ...BASE, mipLevelCount: 4 });
      const frame = device.frame();
      expect(() => frame.pass({ color: [t] }, noop)).toThrow(
        new TypeError(MULTI('pass(): colour target 0')),
      );
      expect(() => frame.pass({ color: [], depth: t }, noop)).toThrow(
        new TypeError(MULTI('pass(): the depth target')),
      );
    } finally {
      await device.dispose();
    }
  });

  it('as a colour target on the CPU tier', async () => {
    const device = await createDevice({ prefer: ['cpu'] });
    try {
      const t = device.texture({ ...BASE, mipLevelCount: 4 });
      expect(() => device.frame().pass({ color: [t] }, noop)).toThrow(
        new TypeError(MULTI('pass(): colour target 0')),
      );
    } finally {
      await device.dispose();
    }
  });

  it('as a storage binding on the WebGPU tier, and as a sampled binding it is taken', () => {
    const t = new TextureImpl(recordingRhi().rhi, { ...BASE, mipLevelCount: 4, storage: true });
    const storage = { resource: { storageFormat: 'rgba8unorm' } } as never;
    const sampled = { resource: {} } as never;
    expect(() => boundResource(t, 'Binding dst', storage)).toThrow(
      new TypeError(MULTI('Binding dst')),
    );
    expect(boundResource(t, 'Binding src', sampled)).toHaveProperty('view');
    const one = new TextureImpl(recordingRhi().rhi, { ...BASE, storage: true });
    expect(boundResource(one, 'Binding dst', storage)).toHaveProperty('view');
  });

  it('as a storage binding on the WebGL2 tier', () => {
    const t = new GlTextureImpl(new GlDrawing(recordingRhi().rhi), { ...BASE, mipLevelCount: 4 });
    const binding = { resource: { textureDim: '2d', storageFormat: 'rgba8unorm' } } as never;
    expect(() => storageOf(t, binding, 'Binding dst')).toThrow(new TypeError(MULTI('Binding dst')));
  });

  it('as the storage image of a kernel call, and as a sampled image it is taken', () => {
    const levels = { mipLevelCount: 4 };
    expect(() => oneMip('f(): parameter "dst"', levels, 1)).toThrow(
      new TypeError(MULTI('f(): parameter "dst"')),
    );
    expect(oneMip('f()', { mipLevelCount: 1 }, 7)).toBe(7);
    expect(oneMip('f()', undefined, 7)).toBe(7);
  });
});

describe('resize() and filter keep the behaviour of a texture of one level', () => {
  it('resize(0, 0) of a texture of one level reaches the device, on both tiers', () => {
    const rec = recordingRhi();
    expect(() => new TextureImpl(rec.rhi, BASE).resize(0, 0)).not.toThrow();
    expect(() => new GlTextureImpl(new GlDrawing(rec.rhi), BASE).resize(0, 0)).not.toThrow();
  });

  it('a filter that is no filter is named as filter when mipmapFilter is omitted', () => {
    const rec = recordingRhi();
    expect(() => new SamplerImpl(rec.rhi, { filter: 'cubic' } as object)).toThrow(
      new TypeError('device.sampler() takes filter "nearest" or "linear"; got the string "cubic".'),
    );
    expect(() => new SamplerImpl(rec.rhi, { mipmapFilter: 'cubic' } as object)).toThrow(
      new TypeError(
        'device.sampler() takes mipmapFilter "nearest" or "linear"; got the string "cubic".',
      ),
    );
  });
});

const SAMPLER_REFUSALS: readonly (readonly [object, string])[] = [
  [
    { mipmapFilter: 'trilinear' },
    'device.sampler() takes mipmapFilter "nearest" or "linear"; got the string "trilinear".',
  ],
  [{ lodMinClamp: -1 }, 'device.sampler() takes lodMinClamp as a number of 0 or more; got -1.'],
  [
    { lodMaxClamp: 'max' },
    'device.sampler() takes lodMaxClamp as a number of 0 or more; got the string "max".',
  ],
  [
    { lodMaxClamp: Infinity },
    'device.sampler() takes lodMaxClamp as a number of 0 or more; got Infinity.',
  ],
  [
    { lodMinClamp: 3, lodMaxClamp: 2 },
    'device.sampler() takes lodMinClamp no more than lodMaxClamp; got 3 and 2.',
  ],
  [
    { lodMinClamp: 1, lodMaxClamp: 0 },
    'device.sampler() takes lodMinClamp no more than lodMaxClamp; got 1 and 0.',
  ],
  [
    { lodMinClamp: 33 },
    'device.sampler() takes lodMinClamp no more than lodMaxClamp; got 33 and 32.',
  ],
];

describe('the mip options of device.sampler()', () => {
  const tiers = [
    ['WebGPU', (o: object) => new SamplerImpl(recordingRhi().rhi, o)],
    ['WebGL2', (o: object) => new GlSamplerImpl(recordingRhi().rhi, o)],
  ] as const;

  const descOf = (o: object, make: (o: object) => { handle: unknown }): object =>
    (make(o).handle as unknown as { desc: object }).desc;

  it.each(tiers)('mipmapFilter follows filter, and the clamps stay unset, on %s', (_t, make) => {
    expect(descOf({}, make)).toMatchObject({ mipmapFilter: 'linear' });
    expect(descOf({}, make)).not.toHaveProperty('lodMinClamp');
    expect(descOf({}, make)).not.toHaveProperty('lodMaxClamp');
    expect(descOf({ filter: 'nearest' }, make)).toMatchObject({
      minFilter: 'nearest',
      mipmapFilter: 'nearest',
    });
  });

  it.each(tiers)('takes mipmapFilter and the clamps of its own on %s', (_t, make) => {
    expect(
      descOf({ filter: 'linear', mipmapFilter: 'nearest', lodMinClamp: 1, lodMaxClamp: 6 }, make),
    ).toMatchObject({
      minFilter: 'linear',
      mipmapFilter: 'nearest',
      lodMinClamp: 1,
      lodMaxClamp: 6,
    });
    expect(descOf({ filter: 'nearest', mipmapFilter: 'linear' }, make)).toMatchObject({
      minFilter: 'nearest',
      mipmapFilter: 'linear',
    });
    expect(descOf({ lodMinClamp: 2, lodMaxClamp: 2 }, make)).toMatchObject({
      lodMinClamp: 2,
      lodMaxClamp: 2,
    });
    expect(descOf({ lodMaxClamp: 0 }, make)).toMatchObject({ lodMaxClamp: 0 });
  });

  it.each(tiers)('refuses what no sampler takes on %s', (_t, make) => {
    for (const [options, text] of SAMPLER_REFUSALS)
      expect(() => make(options), text).toThrow(new TypeError(text));
  });

  it('refuses the same options on the CPU tier', async () => {
    const device = await createDevice({ prefer: ['cpu'] });
    try {
      for (const [options, text] of SAMPLER_REFUSALS)
        expect(() => device.sampler(options as never), text).toThrow(new TypeError(text));
    } finally {
      await device.dispose();
    }
  });
});

describe('the types of the mip members', () => {
  it('Texture.mipLevelCount is a number and Texture.view() gives the exported TextureView', () => {
    expectTypeOf<Texture['mipLevelCount']>().toEqualTypeOf<number>();
    expectTypeOf<ReturnType<RootTexture['view']>>().toEqualTypeOf<RootView>();
    expectTypeOf<RootView>().toEqualTypeOf<{
      readonly texture: RootTexture;
      readonly baseMipLevel: number;
      readonly mipLevelCount: number;
    }>();
    expectTypeOf<NonNullable<Parameters<Texture['view']>[0]>>().toEqualTypeOf<{
      readonly baseMipLevel?: number;
      readonly mipLevelCount?: number;
    }>();
  });
});
