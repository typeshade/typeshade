// The page side of `rhi-mip-tolerance.ts` (change 0177, M4, Decision 5): the blit chain of
// `generateMipmaps` on the WebGPU and the WebGL2 backend, for each format that has a tolerance and
// not a bit-exact rule, held against the float rule over the same bytes.

import { downsample } from '../src/core/mip-filter.js';
import { recordMipmaps } from '../src/rhi/mipmaps/generate.js';
import type { RhiDevice } from '../src/rhi/rhi.js';
import { webgl2Device } from '../src/rhi/webgl2.js';
import { webgpuDevice } from '../src/rhi/webgpu.js';

const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);

function fromHalf(h: number): number {
  const e = (h >> 10) & 31;
  const m = h & 1023;
  const v = e === 0 ? (m / 1024) * 2 ** -14 : (1 + m / 1024) * 2 ** (e - 15);
  return h & 0x8000 ? -v : v;
}

function toHalf(x: number): number {
  const sign = x < 0 || Object.is(x, -0) ? 0x8000 : 0;
  const a = Math.abs(x);
  if (a === 0) return sign;
  let e = Math.floor(Math.log2(a));
  if (e < -14) return sign | Math.round(a / 2 ** -24);
  let m = Math.round((a / 2 ** e - 1) * 1024);
  if (m === 1024) {
    m = 0;
    e += 1;
  }
  return sign | ((e + 15) << 10) | m;
}

const decode = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const encode = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

function r11(v: number, mantissa: number): number {
  const e = (v >> mantissa) & 31;
  const m = v & ((1 << mantissa) - 1);
  return e === 0 ? (m / 2 ** mantissa) * 2 ** -14 : (1 + m / 2 ** mantissa) * 2 ** (e - 15);
}

interface Spec {
  readonly format: string;
  readonly channels: number;
  readonly texelBytes: number;
  readonly make: (n: number) => number[];
  readonly bytes: (texels: ArrayLike<number>) => Uint8Array;
  readonly values: (bytes: Uint8Array) => number[];
  readonly reference: (src: number[], w: number, h: number, levels: number) => number[][];
}

const seeded = (n: number, scale: number): number[] => {
  let s = 12345;
  return Array.from(
    { length: n },
    () => ((s = (s * 1103515245 + 12345) & 0x7fffffff), ((s % 9973) / 9973) * scale),
  );
};

function chainOf(src: ArrayLike<number>, w: number, h: number, channels: number, levels: number) {
  const out: ArrayLike<number>[] = [];
  let cur = src;
  let [cw, ch] = [w, h];
  for (let l = 1; l < levels; l++) {
    const next = downsample(cur, cw, ch, channels, 'float');
    out.push(next.texels);
    [cur, cw, ch] = [next.texels, next.width, next.height];
  }
  return out;
}

const SPECS: Spec[] = [
  {
    format: 'rgba8unorm-srgb',
    channels: 4,
    texelBytes: 4,
    make: (n) => Array.from({ length: n }, (_, i) => Math.floor(seeded(n, 256)[i]!)),
    bytes: (t) => Uint8Array.from(t as number[]),
    values: (b) => Array.from(b),
    reference(src, w, h, levels) {
      const linear = src.map((v, i) => (i % 4 === 3 ? v / 255 : decode(v / 255)));
      return chainOf(linear, w, h, 4, levels).map((l) =>
        Array.from(l, (v, i) => Math.round((i % 4 === 3 ? v : encode(v)) * 255)),
      );
    },
  },
  {
    format: 'rgba16float',
    channels: 4,
    texelBytes: 8,
    make: (n) => seeded(n, 4).map((v) => fromHalf(toHalf(v))),
    bytes: (t) => new Uint8Array(Uint16Array.from(t as number[], toHalf).buffer),
    values: (b) => Array.from(new Uint16Array(b.buffer, b.byteOffset, b.byteLength / 2), fromHalf),
    reference: (src, w, h, levels) =>
      chainOf(src, w, h, 4, levels).map((l) => Array.from(l, (v) => fromHalf(toHalf(v)))),
  },
  {
    format: 'rgba32float',
    channels: 4,
    texelBytes: 16,
    make: (n) => seeded(n, 4).map(Math.fround),
    bytes: (t) => new Uint8Array(Float32Array.from(t as number[]).buffer),
    values: (b) => Array.from(new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4)),
    reference: (src, w, h, levels) => chainOf(src, w, h, 4, levels).map((l) => Array.from(l)),
  },
  {
    format: 'rg11b10ufloat',
    channels: 3,
    texelBytes: 4,
    make: (n) => seeded(n, 4),
    bytes: () => new Uint8Array(0),
    values: (b) => {
      const words = new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4);
      return Array.from(words).flatMap((w) => [
        r11(w & 2047, 6),
        r11((w >>> 11) & 2047, 6),
        r11(w >>> 22, 5),
      ]);
    },
    reference: () => [],
  },
];

function bitsOf(v: number): number {
  f32[0] = v;
  return u32[0]!;
}

async function generate(
  device: RhiDevice,
  spec: Spec,
  w: number,
  h: number,
  levels: number,
  bytes: Uint8Array,
) {
  const tex = device.createTexture({
    size: [w, h, 1],
    format: spec.format,
    usage: ['render', 'sampled', 'copy-src', 'copy-dst'],
    mipLevelCount: levels,
  });
  device.writeTexture(tex, bytes, { bytesPerRow: w * spec.texelBytes, width: w, height: h });
  const encoder = device.createCommandEncoder();
  recordMipmaps(device, encoder, tex);
  await device.submit([encoder]);
  const out: number[][] = [];
  for (let l = 1; l < levels; l++)
    out.push(spec.values(await device.readTexture(tex, spec.texelBytes, { mipLevel: l })));
  device.destroyTexture(tex);
  return out;
}

export interface ToleranceRow {
  readonly backend: string;
  readonly format: string;
  readonly size: string;
  readonly against: string;
  readonly texels: number;
  readonly differing: number;
  readonly maxAbs: number;
  readonly maxUlp: number;
}

function compare(
  backend: string,
  spec: Spec,
  size: string,
  against: string,
  got: number[][],
  want: ArrayLike<number>[],
): ToleranceRow {
  let texels = 0;
  let differing = 0;
  let maxAbs = 0;
  let maxUlp = 0;
  got.forEach((level, l) =>
    level.forEach((v, i) => {
      const w = want[l]![i]!;
      texels += 1;
      if (v === w) return;
      differing += 1;
      maxAbs = Math.max(maxAbs, Math.abs(v - w));
      if (spec.format.endsWith('float') && spec.format !== 'rgba16float')
        maxUlp = Math.max(maxUlp, Math.abs(bitsOf(v) - bitsOf(w)));
      if (spec.format === 'rgba16float') maxUlp = Math.max(maxUlp, Math.abs(toHalf(v) - toHalf(w)));
    }),
  );
  return { backend, format: spec.format, size, against, texels, differing, maxAbs, maxUlp };
}

async function run(): Promise<ToleranceRow[]> {
  const gpu = (
    navigator as unknown as {
      gpu: {
        requestAdapter(): Promise<{
          requestDevice(o?: object): Promise<object>;
          features: Set<string>;
        }>;
      };
    }
  ).gpu;
  const adapter = await gpu.requestAdapter();
  const wanted = adapter.features.has('rg11b10ufloat-renderable')
    ? ['rg11b10ufloat-renderable']
    : [];
  const nativeGpu = await adapter.requestDevice({ requiredFeatures: wanted });
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2')!;
  const devices: [string, RhiDevice][] = [
    ['webgpu', webgpuDevice(nativeGpu as never)],
    ['webgl2', webgl2Device(gl)],
  ];
  const rows: ToleranceRow[] = [];
  for (const [w, h, levels] of [
    [7, 5, 3],
    [33, 17, 6],
  ] as const) {
    for (const spec of SPECS) {
      const size = `${w}x${h}`;
      const texels = spec.make(w * h * spec.channels);
      const bytes = spec.format === 'rg11b10ufloat' ? undefined : spec.bytes(texels);
      const want = bytes === undefined ? [] : spec.reference(texels, w, h, levels);
      const made: Record<string, number[][]> = {};
      for (const [backend, device] of devices) {
        if (bytes === undefined) {
          const words = new Uint32Array(w * h);
          words.forEach((_, i) => {
            const r = (i * 2654435761) >>> 0;
            const field = (bits: number, shift: number, mantissa: number): number =>
              (((((r >>> shift) & 31) % 20) << mantissa) |
                ((r >>> (shift + 5)) & ((1 << mantissa) - 1))) &
              ((1 << bits) - 1);
            words[i] = (field(11, 0, 6) | (field(11, 3, 6) << 11) | (field(10, 7, 5) << 22)) >>> 0;
          });
          try {
            made[backend] = await generate(
              device,
              spec,
              w,
              h,
              levels,
              new Uint8Array(words.buffer),
            );
          } catch (e) {
            rows.push({
              backend,
              format: spec.format,
              size,
              against: `refused: ${(e as Error).message.slice(0, 90)}`,
              texels: 0,
              differing: 0,
              maxAbs: 0,
              maxUlp: 0,
            });
          }
          continue;
        }
        try {
          made[backend] = await generate(device, spec, w, h, levels, bytes);
          rows.push(
            compare(backend, spec, size, 'the float rule on the bytes', made[backend]!, want),
          );
        } catch (e) {
          rows.push({
            backend,
            format: spec.format,
            size,
            against: `refused: ${(e as Error).message.slice(0, 90)}`,
            texels: 0,
            differing: 0,
            maxAbs: 0,
            maxUlp: 0,
          });
        }
      }
      if (made['webgpu'] !== undefined && made['webgl2'] !== undefined)
        rows.push(compare('webgl2', spec, size, 'webgpu', made['webgl2'], made['webgpu']));
    }
  }
  return rows;
}

(globalThis as Record<string, unknown>)['__runMipTolerance'] = run;
