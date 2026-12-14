// Verifies: Rule 11.11, Rule 12.5.

import { afterAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hostFace } from '../compiler/ts/host-face.js';
import { CpuTexture } from '../core/cpu-texture.js';
import { kernelQueue } from '../core/resident.js';
import { recordingRhi } from '../rhi/recording-rhi.js';
import { webgpuDevice } from '../rhi/webgpu.js';
import { createDevice } from './device.js';
import { GlDrawing } from './gl-draw/drawing.js';
import { GlTextureImpl } from './gl-draw/texture.js';
import { TextureImpl, type Texture } from './resources.js';

const RUNTIME = resolve(__dirname, '../runtime/host/runtime.ts');
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const COPY = `"use typeshade";
export function copy(
  src: texture_2d<f32>,
  dst: texture_storage_2d<"rgba8unorm", "write">,
  w: u32,
  h: u32,
) {
  for (let i: u32 = 0; i < w * h; i++) {
    textureStore(dst, vec2u(i % w, i / w), textureLoad(src, vec2u(i % w, i / w), 0));
  }
}
`;

async function loadCopy(): Promise<(...a: unknown[]) => Promise<unknown>> {
  const face = hostFace(COPY, { fileName: '/app/copy.shade.ts', runtime: RUNTIME });
  expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-texture-write-'));
  dirs.push(dir);
  const file = join(dir, 'copy.shade.mjs');
  writeFileSync(file, face.code!);
  return ((await import(/* @vite-ignore */ pathToFileURL(file).href)) as { copy: never }).copy;
}

const counting = (n: number, bytes = 1): Uint8Array =>
  Uint8Array.from({ length: n * bytes }, (_, i) => i + 1);

const refusals = (t: Texture): readonly (readonly [string, () => unknown])[] => [
  [
    'write(): a 2 × 2 region of a rgba8unorm texture takes 16 bytes, 2 rows of 8. Got 15.',
    () => t.write(new Uint8Array(15)),
  ],
  [
    'write() takes bytes: a typed array or a DataView. Got an array of length 16.',
    () => t.write(new Array(16).fill(0) as never),
  ],
  [
    'write(): layer 1 is not a whole number from 0 to 0. This texture has 1 layer.',
    () => t.write(new Uint8Array(16), { layer: 1 }),
  ],
  [
    'write(): layer 0.5 is not a whole number from 0 to 0. This texture has 1 layer.',
    () => t.write(new Uint8Array(16), { layer: 0.5 }),
  ],
  [
    'write(): mipLevel 1 is not a whole number from 0 to 0. This texture has 1 mip level.',
    () => t.write(new Uint8Array(16), { mipLevel: 1 }),
  ],
  [
    'write(): origin takes [x, y] of whole numbers. Got an array of length 1.',
    () => t.write(new Uint8Array(4), { origin: [1] as never }),
  ],
  [
    'write(): origin takes [x, y] of whole numbers. Got [-1, 0].',
    () => t.write(new Uint8Array(4), { origin: [-1, 0] }),
  ],
  [
    'write(): size takes [x, y] of whole numbers of 1 or more. Got [0, 1].',
    () => t.write(new Uint8Array(0), { size: [0, 1] }),
  ],
  [
    'write(): the region 1, 1, 2 × 2 is outside level 0, which is 2 × 2.',
    () => t.write(new Uint8Array(16), { origin: [1, 1], size: [2, 2] }),
  ],
  [
    'write(): the region 2, 0, 1 × 1 is outside level 0, which is 2 × 2.',
    () => t.write(new Uint8Array(4), { origin: [2, 0], size: [1, 1] }),
  ],
];

describe('Texture.write() refuses what does not fit, on each class of texture', () => {
  it('TextureImpl refuses before it calls the device', () => {
    const rec = recordingRhi();
    const t = new TextureImpl(rec.rhi, { size: [2, 2], format: 'rgba8unorm' });
    for (const [text, act] of refusals(t)) expect(act, text).toThrow(new TypeError(text));
    expect(rec.textureWrites).toEqual([]);
  });

  it('GlTextureImpl refuses before it queues a write', async () => {
    const rec = recordingRhi();
    const t = new GlTextureImpl(new GlDrawing(rec.rhi), { size: [2, 2], format: 'rgba8unorm' });
    for (const [text, act] of refusals(t)) expect(act, text).toThrow(new TypeError(text));
    await kernelQueue.idle();
    expect(rec.textureWrites).toEqual([]);
  });

  it('CpuTexture refuses, and keeps its texels', () => {
    const t = new CpuTexture(2, 2, 'rgba8unorm');
    for (const [text, act] of refusals(t as unknown as Texture))
      expect(act, text).toThrow(new TypeError(text));
    expect([...t.texels]).toEqual(new Array(16).fill(0));
  });
});

describe('Texture.write() names the layers, the formats and the forms it does not take', () => {
  const make = (options: object, rec = recordingRhi()) => ({
    rec,
    t: new TextureImpl(rec.rhi, { size: [2, 2], format: 'rgba8unorm', ...options }),
  });

  it('refuses a layer past the last layer of an array texture', () => {
    const { t, rec } = make({ size: [2, 2, 3] });
    expect(() => t.write(new Uint8Array(16), { layer: 3 })).toThrow(
      'write(): layer 3 is not a whole number from 0 to 2. This texture has 3 layers.',
    );
    t.write(new Uint8Array(16), { layer: 2 });
    expect(rec.textureWrites.map((w) => w.layer)).toEqual([2]);
  });

  it('refuses a 3D texture and a multisampled texture', () => {
    expect(() => make({ size: [2, 2, 2], dimension: '3d' }).t.write(new Uint8Array(16))).toThrow(
      'write(): a 3D texture is not supported yet. A layer of a 3D texture is a depth slice, which this slice does not write.',
    );
    expect(() => make({ sampleCount: 4 }).t.write(new Uint8Array(16))).toThrow(
      'write(): a multisampled texture is drawn into, not written.',
    );
  });

  it('refuses depth32float with "cannot" and the other formats without a layout as not supported yet', () => {
    expect(() => make({ format: 'depth32float' }).t.write(new Uint8Array(16))).toThrow(
      'write() cannot write a depth32float texture. It writes the uncompressed colour formats.',
    );
    for (const format of ['depth16unorm', 'stencil8', 'bc1-rgba-unorm'])
      expect(() => make({ format }).t.write(new Uint8Array(16))).toThrow(
        `write(): a ${format} texture is not supported yet, as it has no byte layout here (Rule 11.11). It writes the uncompressed colour formats.`,
      );
  });

  it('refuses a write after destroy()', () => {
    const { t } = make({});
    t.destroy();
    expect(() => t.write(new Uint8Array(16))).toThrow(
      'write(): the texture was destroyed; make a new one with device.texture().',
    );
  });

  it('refuses a layer and a level of read() and readFloats() with the same texts', async () => {
    const { t } = make({ size: [2, 2, 2] });
    await expect(t.read({ layer: 2 })).rejects.toThrow(
      'read(): layer 2 is not a whole number from 0 to 1. This texture has 2 layers.',
    );
    await expect(t.readFloats({ mipLevel: 1 })).rejects.toThrow(
      'readFloats(): mipLevel 1 is not a whole number from 0 to 0. This texture has 1 mip level.',
    );
    const volume = make({ size: [2, 2, 2], dimension: '3d' }).t;
    await expect(volume.read({ layer: 1 })).rejects.toThrow(
      'read(): a layer of a 3D texture is not supported yet. A layer of a 3D texture is a depth slice, which this slice does not read.',
    );
    await expect(volume.read()).resolves.toBeInstanceOf(Uint8Array);
  });

  it('refuses a write that the host texture has no COPY_DST for', () => {
    const native = {
      features: new Set<string>(),
      limits: {},
      queue: { writeTexture: () => undefined },
      createTexture: () => ({}),
    };
    const rhi = webgpuDevice(native);
    const host = {
      width: 2,
      height: 2,
      format: 'rgba8unorm',
      mipLevelCount: 1,
      depthOrArrayLayers: 1,
      usage: 0x04,
      createView: () => ({}),
      destroy: () => undefined,
    };
    const rejected = new TextureImpl(rhi, host);
    expect(() => rejected.write(new Uint8Array(16))).toThrow(
      "write(): the host's texture has no COPY_DST usage. Add GPUTextureUsage.COPY_DST where the host makes it.",
    );
  });

  it('refuses a host texture that is 3D or multisampled, before its usage', async () => {
    const native = {
      features: new Set<string>(),
      limits: {},
      queue: { writeTexture: () => undefined },
      createTexture: () => ({}),
    };
    const wrap = (extra: object) =>
      new TextureImpl(webgpuDevice(native), {
        width: 2,
        height: 2,
        format: 'rgba8unorm',
        mipLevelCount: 1,
        depthOrArrayLayers: 2,
        usage: 0x04,
        createView: () => ({}),
        destroy: () => undefined,
        ...extra,
      });
    const volume = wrap({ dimension: '3d' });
    expect(() => volume.write(new Uint8Array(16))).toThrow(
      'write(): a 3D texture is not supported yet. A layer of a 3D texture is a depth slice, which this slice does not write.',
    );
    await expect(volume.read({ layer: 1 })).rejects.toThrow(
      'read(): a layer of a 3D texture is not supported yet. A layer of a 3D texture is a depth slice, which this slice does not read.',
    );
    await expect(volume.readFloats({ layer: 1 })).rejects.toThrow(
      'readFloats(): a layer of a 3D texture is not supported yet. A layer of a 3D texture is a depth slice, which this slice does not read.',
    );
    expect(() => wrap({ sampleCount: 4 }).write(new Uint8Array(16))).toThrow(
      'write(): a multisampled texture is drawn into, not written.',
    );
  });

  it('refuses an snorm format on WebGL2 only', () => {
    const rec = recordingRhi();
    const gl = new GlTextureImpl(new GlDrawing(rec.rhi), { size: [2, 2], format: 'rgba8snorm' });
    expect(() => gl.write(new Uint8Array(16))).toThrow(
      'write(): a rgba8snorm texture is not supported yet on the WebGL2 tier, as a target, a read-back or a write (Rule 11.11).',
    );
    new TextureImpl(recordingRhi().rhi, { size: [2, 2], format: 'rgba8snorm' }).write(
      new Uint8Array(16),
    );
  });
});

describe('Texture.write() hands the device the layer, the level, the origin and the size', () => {
  it('TextureImpl gives the region and tight rows to the device', () => {
    const rec = recordingRhi();
    const t = new TextureImpl(rec.rhi, { size: [8, 4, 3], format: 'rgba16float' });
    t.write(counting(2 * 2, 8), { layer: 2, origin: [3, 1], size: [2, 2] });
    t.write(new Uint16Array(8 * 4 * 4));
    expect(rec.textureWrites.map((w) => w.region)).toEqual([
      { bytesPerRow: 16, width: 2, height: 2, mipLevel: 0, layer: 2, origin: [3, 1] },
      { bytesPerRow: 64, width: 8, height: 4, mipLevel: 0, layer: 0, origin: [0, 0] },
    ]);
  });

  it('takes the rest of the level from the origin when size is omitted, and ignores the element type', () => {
    const rec = recordingRhi();
    const t = new TextureImpl(rec.rhi, { size: [4, 4], format: 'r32float' });
    const backing = new Float32Array(32);
    t.write(new Float32Array(backing.buffer, 4 * 5, 6), { origin: [2, 1] });
    expect(rec.textureWrites[0]!.region).toMatchObject({ width: 2, height: 3, origin: [2, 1] });
    expect(rec.textureWrites[0]!.bytes).toHaveLength(24);
  });

  it('takes a DataView', () => {
    const rec = recordingRhi();
    const t = new TextureImpl(rec.rhi, { size: [2, 1], format: 'rg8unorm' });
    t.write(new DataView(new ArrayBuffer(4)));
    expect(rec.textureWrites).toHaveLength(1);
  });

  it('read() and readFloats() give the layer to the device', async () => {
    const rec = recordingRhi();
    const t = new TextureImpl(rec.rhi, { size: [2, 2, 4], format: 'rgba8unorm' });
    await t.read({ layer: 3 });
    await t.readFloats({ layer: 1 });
    await t.read();
    expect(rec.reads.map((r) => [r.layer, r.mipLevel])).toEqual([
      [3, 0],
      [1, 0],
      [0, 0],
    ]);
  });
});

describe('Texture.write() on the WebGPU tier is one queue.writeTexture call', () => {
  const recordingNative = () => {
    const calls: { name: string; args: unknown[] }[] = [];
    const record =
      (name: string, result: (...a: unknown[]) => unknown = () => ({})) =>
      (...args: unknown[]) => {
        calls.push({ name, args });
        return result(...args);
      };
    const native = {
      features: new Set<string>(),
      limits: {},
      queue: {
        submit: record('submit'),
        writeTexture: record('writeTexture'),
        onSubmittedWorkDone: async () => undefined,
      },
      createTexture: (d: unknown) => ({
        width: (d as { size: number[] }).size[0],
        height: (d as { size: number[] }).size[1],
        format: (d as { format: string }).format,
        mipLevelCount: 1,
        depthOrArrayLayers: (d as { size: number[] }).size[2],
        usage: (d as { usage: number }).usage,
        createView: () => ({}),
        destroy: () => undefined,
      }),
    };
    return { native, calls };
  };

  it('passes the layer as the z of the origin, and derives the bytes of a row', () => {
    const { native, calls } = recordingNative();
    const t = new TextureImpl(webgpuDevice(native), { size: [4, 4, 3], format: 'rgba8unorm' });
    const tile = counting(2 * 2, 4);
    t.write(tile, { layer: 2, origin: [1, 2], size: [2, 2] });
    expect(calls.map((c) => c.name)).toEqual(['writeTexture']);
    expect(calls[0]!.args).toEqual([
      { texture: expect.anything(), origin: [1, 2, 2] },
      tile,
      { bytesPerRow: 8 },
      [2, 2, 1],
    ]);
  });

  it('is on the queue before a later submit, and a read that follows it', async () => {
    const { native, calls } = recordingNative();
    const t = new TextureImpl(webgpuDevice(native), { size: [2, 2], format: 'rgba8unorm' });
    const rhi = webgpuDevice(native);
    t.write(new Uint8Array(16));
    void rhi.submit([]);
    expect(calls.map((c) => c.name)).toEqual(['writeTexture', 'submit']);
  });
});

describe('Texture.write() on the WebGL2 tier follows the order of the calls before it', () => {
  it('runs after the work queued before it, before the work queued after it, on a copy of the data', async () => {
    const rec = recordingRhi();
    const t = new GlTextureImpl(new GlDrawing(rec.rhi), { size: [2, 2], format: 'rgba8unorm' });
    let release!: () => void;
    const gate = new Promise<void>((resolveGate) => (release = resolveGate));
    const earlier = kernelQueue.run(async () => {
      await gate;
      rec.log.push('earlier work ends');
    });
    const data = counting(4, 4);
    t.write(data);
    data.fill(0);
    const read = t.read();
    expect(rec.log).not.toContain('writeTexture#0');
    release();
    await Promise.all([earlier, read]);
    expect(rec.log.filter((e) => /^(earlier|writeTexture|readTexture)/.test(e))).toEqual([
      'earlier work ends',
      'writeTexture#0',
      'readTexture#0',
    ]);
    expect([...rec.textureWrites[0]!.bytes]).toEqual([...counting(4, 4)]);
  });

  it('refuses a layer of read() and readFloats() on a texture of one layer', async () => {
    const t = new GlTextureImpl(new GlDrawing(recordingRhi().rhi), {
      size: [2, 2],
      format: 'rgba8unorm',
    });
    await expect(t.read({ layer: 1 })).rejects.toThrow(
      'read(): layer 1 is not a whole number from 0 to 0. This texture has 1 layer.',
    );
    await expect(t.readFloats({ mipLevel: 2 })).rejects.toThrow(
      'readFloats(): mipLevel 2 is not a whole number from 0 to 0. This texture has 1 mip level.',
    );
  });

  it('keeps the error of a failed write and gives it to the next read once', async () => {
    const rec = recordingRhi();
    const t = new GlTextureImpl(new GlDrawing(rec.rhi), { size: [2, 2], format: 'rgba8unorm' });
    const failing = new Error('the GL call failed');
    const original = rec.rhi.writeTexture.bind(rec.rhi);
    rec.rhi.writeTexture = () => {
      throw failing;
    };
    t.write(new Uint8Array(16));
    await kernelQueue.idle();
    rec.rhi.writeTexture = original;
    await expect(t.read()).rejects.toBe(failing);
    await expect(t.read()).resolves.toBeInstanceOf(Uint8Array);
  });
});

describe('Texture.write() on the CPU tier', () => {
  it('writes a region, a layer and the whole of a texture, byte for byte', async () => {
    const dev = await createDevice({ prefer: ['cpu'] });
    try {
      const atlas = dev.texture({ size: [4, 2, 3], format: 'rgba8unorm' });
      const tile = counting(2 * 2, 4);
      atlas.write(tile, { layer: 2, origin: [1, 0], size: [2, 2] });
      const layer2 = await atlas.read({ layer: 2 });
      expect([...layer2]).toEqual([
        ...[0, 0, 0, 0, ...tile.subarray(0, 8), 0, 0, 0, 0],
        ...[0, 0, 0, 0, ...tile.subarray(8, 16), 0, 0, 0, 0],
      ]);
      expect([...(await atlas.read({ layer: 1 }))]).toEqual(new Array(32).fill(0));
      expect([...(await atlas.read())]).toEqual(new Array(32).fill(0));
      const all = counting(4 * 2, 4);
      atlas.write(all, { layer: 1 });
      expect([...(await atlas.read({ layer: 1 }))]).toEqual([...all]);
    } finally {
      await dev.dispose();
    }
  });

  it.each([
    ['rgba8unorm', 4],
    ['bgra8unorm', 4],
    ['r8unorm', 1],
    ['rg8unorm', 2],
    ['rgba8uint', 4],
    ['rgba16float', 8],
    ['r32float', 4],
    ['rgba32float', 16],
    ['rgba32uint', 16],
    ['rgba32sint', 16],
  ])('round-trips a %s texture of %i-byte texels', async (format, texel) => {
    const dev = await createDevice({ prefer: ['cpu'] });
    try {
      const t = dev.texture({ size: [3, 2], format });
      const data = counting(3 * 2, texel);
      t.write(data);
      expect([...(await t.read())]).toEqual([...data]);
    } finally {
      await dev.dispose();
    }
  });

  it('writes a kernel-only texture of one layer through the core CpuTexture', async () => {
    const dev = await createDevice({ prefer: ['cpu'] });
    try {
      const t = dev.texture({ size: [2, 2], format: 'rgba8sint' });
      expect(t).toBeInstanceOf(CpuTexture);
      const data = counting(2, 4);
      t.write(data, { origin: [0, 1] });
      expect([...(await t.read())]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, ...data]);
      expect(() => t.write(data, { layer: 1 })).toThrow(
        'write(): layer 1 is not a whole number from 0 to 0. This texture has 1 layer.',
      );
    } finally {
      await dev.dispose();
    }
  });

  it('a kernel call that follows write() reads the written texels', async () => {
    const copy = await loadCopy();
    const dev = await createDevice({ prefer: ['cpu'] });
    try {
      const src = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
      const dst = dev.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
      const data = counting(4, 4);
      src.write(data);
      data.fill(0);
      await copy(src, dst, 2, 2);
      expect([...(await dst.read())]).toEqual([...counting(4, 4)]);
      src.write(new Uint8Array(16).fill(9));
      await copy(src, dst, 2, 2);
      expect([...(await dst.read())]).toEqual(new Array(16).fill(9));
    } finally {
      await dev.dispose();
    }
  });
});

describe('Texture.write() keeps the order of the calls on each tier', () => {
  const held = () => {
    let release!: () => void;
    const gate = new Promise<void>((resolveGate) => (release = resolveGate));
    return { release, earlier: kernelQueue.run(() => gate) };
  };

  it('TextureImpl writes after the call queued before it and before the read after it', async () => {
    const rec = recordingRhi();
    const t = new TextureImpl(rec.rhi, { size: [2, 2], format: 'rgba8unorm' });
    const { release, earlier } = held();
    const data = counting(4, 4);
    t.write(data);
    data.fill(0);
    const read = t.read();
    expect(rec.textureWrites).toEqual([]);
    release();
    await Promise.all([earlier, read]);
    expect(rec.log.filter((e) => /^(writeTexture|readTexture)/.test(e))).toEqual([
      'writeTexture#0',
      'readTexture#0',
    ]);
    expect([...rec.textureWrites[0]!.bytes]).toEqual([...counting(4, 4)]);
  });

  it('TextureImpl writes at once when no call is queued', () => {
    const rec = recordingRhi();
    new TextureImpl(rec.rhi, { size: [2, 2], format: 'rgba8unorm' }).write(new Uint8Array(16));
    expect(rec.textureWrites).toHaveLength(1);
  });

  it('TextureImpl gives the error of a queued write to the next read once', async () => {
    const rec = recordingRhi();
    const t = new TextureImpl(rec.rhi, { size: [2, 2], format: 'rgba8unorm' });
    const failing = new Error('the device call failed');
    const original = rec.rhi.writeTexture.bind(rec.rhi);
    rec.rhi.writeTexture = () => {
      throw failing;
    };
    const { release, earlier } = held();
    t.write(new Uint8Array(16));
    release();
    await earlier;
    await kernelQueue.idle();
    rec.rhi.writeTexture = original;
    await expect(t.read()).rejects.toBe(failing);
    await expect(t.read()).resolves.toBeInstanceOf(Uint8Array);
  });

  it('CpuTexture reads what it held before a write and after it, in the order of the calls', async () => {
    const t = new CpuTexture(2, 2, 'rgba8unorm');
    const { release, earlier } = held();
    const before = t.read();
    const data = new Uint8Array(16).fill(9);
    t.write(data);
    data.fill(0);
    const after = t.read();
    const floats = t.readFloats();
    expect([...t.texels]).toEqual(new Array(16).fill(0));
    release();
    await earlier;
    expect([...(await before)]).toEqual(new Array(16).fill(0));
    expect([...(await after)]).toEqual(new Array(16).fill(9));
    expect([...(await floats)]).toEqual(new Array(16).fill(Math.fround(9 / 255)));
  });

  it('a kernel call made before write() sees the old texels, and one after it the new ones', async () => {
    const copy = await loadCopy();
    const dev = await createDevice({ prefer: ['cpu'] });
    try {
      const src = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
      const dst = dev.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
      src.write(new Uint8Array(16).fill(1));
      const before = copy(src, dst, 2, 2);
      src.write(new Uint8Array(16).fill(9));
      await before;
      expect([...(await dst.read())]).toEqual(new Array(16).fill(1));
      await copy(src, dst, 2, 2);
      expect([...(await dst.read())]).toEqual(new Array(16).fill(9));
    } finally {
      await dev.dispose();
    }
  });
});

describe('CpuTexture write(), read() and readFloats() in detail', () => {
  it('writes rows at the width of the texture from an origin, not at the width of the region', () => {
    const t = new CpuTexture(4, 3, 'rgba8unorm');
    t.write(counting(2 * 2, 4), { origin: [1, 1], size: [2, 2] });
    const row = (y: number) => [...t.texels.subarray(y * 16, (y + 1) * 16)];
    expect(row(0)).toEqual(new Array(16).fill(0));
    expect(row(1)).toEqual([0, 0, 0, 0, ...counting(8, 1), 0, 0, 0, 0]);
    expect(row(2)).toEqual([0, 0, 0, 0, ...counting(16, 1).slice(8), 0, 0, 0, 0]);
  });

  it('rejects a refused layer and does not throw', async () => {
    const t = new CpuTexture(2, 2, 'rgba8unorm');
    let read: Promise<unknown> | undefined;
    expect(() => (read = t.read({ layer: 1 }))).not.toThrow();
    await expect(read).rejects.toThrow(
      'read(): layer 1 is not a whole number from 0 to 0. This texture has 1 layer.',
    );
    await expect(t.readFloats({ mipLevel: 1 })).rejects.toThrow(
      'readFloats(): mipLevel 1 is not a whole number from 0 to 0. This texture has 1 mip level.',
    );
  });
});
