// ═══ The CPU tier's texture memory (change 0077, part 5; Rule 11.7, Rule 8.23) ═══
//
// Before change 0077 the CPU oracle had no texture memory: a texture read gave opaque black under
// `gpuStubs`, and a store went nowhere (`GPU_STUBS` in `core/cpu-runtime.ts`). A kernel function
// that takes a texture runs on the CPU tier through this file: a `CpuTexture` holds the texels of a
// 2D texture, level by level in row order, as the bytes of its format, and the three builtins a kernel function
// reaches it with, `textureLoad`, `textureStore` and `textureDimensions`, read and write them.
//
// A store converts the value as WebGPU converts it for the format: a float format keeps an `f32`, a
// `unorm` or `snorm` format clamps to its range and rounds to the nearest step, and an integer
// format keeps the low bits. A load outside the texture reads the nearest texel inside, and a
// store outside it is dropped: two of the results WGSL allows, the ones the WebGL2 memory root
// gives (surface §33). Filtering is no part of it: a sampled read keeps the stub contract.
//
// Like the rest of `typeshade/runtime` it imports no compiler.

import type { CpuValue } from './cpu-runtime.js';
import { kernelQueue } from './submission.js';
import { cpuTextures, isCpuTexture } from './cpu-texture-brand.js';
import {
  levelSize,
  textureTarget,
  type TextureRegion,
  type TextureShape,
} from './texture-target.js';
import { planWrite } from './texture-write.js';

/** How a format holds a channel. */
type Element =
  'unorm8' | 'snorm8' | 'uint8' | 'sint8' | 'uint16' | 'sint16' | 'f32' | 'u32' | 'i32';

/** The formats the CPU tier holds, with their channel count and element. `bgra8unorm` keeps its
 *  bytes in blue, green, red, alpha order, as WebGPU's `read()` gives them. */
const FORMATS: Readonly<Record<string, { readonly n: number; readonly e: Element }>> = {
  rgba8unorm: { n: 4, e: 'unorm8' },
  bgra8unorm: { n: 4, e: 'unorm8' },
  rgba8snorm: { n: 4, e: 'snorm8' },
  rgba8uint: { n: 4, e: 'uint8' },
  rgba8sint: { n: 4, e: 'sint8' },
  rgba16uint: { n: 4, e: 'uint16' },
  rgba16sint: { n: 4, e: 'sint16' },
  r32float: { n: 1, e: 'f32' },
  rg32float: { n: 2, e: 'f32' },
  rgba32float: { n: 4, e: 'f32' },
  r32uint: { n: 1, e: 'u32' },
  rg32uint: { n: 2, e: 'u32' },
  rgba32uint: { n: 4, e: 'u32' },
  r32sint: { n: 1, e: 'i32' },
  rg32sint: { n: 2, e: 'i32' },
  rgba32sint: { n: 4, e: 'i32' },
};

const ARRAYS = {
  unorm8: Uint8Array,
  snorm8: Int8Array,
  uint8: Uint8Array,
  sint8: Int8Array,
  uint16: Uint16Array,
  sint16: Int16Array,
  f32: Float32Array,
  u32: Uint32Array,
  i32: Int32Array,
} as const;

const BYTES = {
  unorm8: 1,
  snorm8: 1,
  uint8: 1,
  sint8: 1,
  uint16: 2,
  sint16: 2,
  f32: 4,
  u32: 4,
  i32: 4,
} as const;

type Texels =
  Uint8Array | Int8Array | Uint16Array | Int16Array | Float32Array | Uint32Array | Int32Array;

/** Why a texture of `format` is not supported yet on the CPU tier (Rule 11.7), or undefined. */
export function cpuFormatNames(): string {
  return Object.keys(FORMATS).join(', ');
}

export function cpuFormatGap(format: string): string | undefined {
  return FORMATS[format] !== undefined
    ? undefined
    : `a ${format} texture is not supported yet on the CPU tier (Rule 11.7); the CPU tier holds ${cpuFormatNames()}`;
}

type CpuReadOptions = { readonly layer?: number; readonly mipLevel?: number };
type CpuWriteOptions = CpuReadOptions & {
  readonly origin?: readonly [number, number];
  readonly size?: readonly [number, number];
};

export interface CpuImageData {
  readonly width: number;
  readonly height: number;
  readonly data: ArrayLike<number>;
}

/**
 * A 2D texture in the CPU tier's memory (change 0077): its levels, each in row order, each texel the
 * bytes of its format. It has the shape of a program runtime's `Texture`: `width`, `height`, `format`,
 * `read()`, `readFloats()` and `destroy()`.
 */
export class CpuTexture {
  readonly format: string;
  readonly width: number;
  readonly height: number;
  /** The texels of every level, level by level, `n` channels to a texel. */
  readonly texels: Texels;
  readonly levels: number;
  readonly #offsets: readonly number[];
  readonly #n: number;
  readonly #e: Element;

  constructor(
    width: number,
    height: number,
    format: string,
    memory?: ArrayBuffer,
    levels: number = 1,
  ) {
    const f = FORMATS[format];
    if (f === undefined) throw new TypeError(cpuFormatGap(format));
    const most = Math.floor(Math.log2(Math.max(width, height, 1))) + 1;
    if (!Number.isInteger(levels) || levels < 1 || levels > most)
      throw new TypeError(
        `A ${width} x ${height} CPU texture has 1 to ${most} mip levels; got ${String(levels)}.`,
      );
    this.format = format;
    this.width = width;
    this.height = height;
    this.#n = f.n;
    this.#e = f.e;
    this.levels = levels;
    const offsets = [0];
    for (let l = 0; l < levels; l++)
      offsets.push(offsets[l]! + levelSize(width, l) * levelSize(height, l) * f.n);
    this.#offsets = offsets;
    const total = offsets[levels]!;
    this.texels = new ARRAYS[f.e](memory ?? new ArrayBuffer(total * BYTES[f.e]), 0, total);
    cpuTextures.add(this);
  }

  /** The CPU tier's copy of an `ImageData`: an `rgba8unorm` texture of its bytes. */
  static fromImageData(img: CpuImageData): CpuTexture {
    const t = new CpuTexture(img.width, img.height, 'rgba8unorm');
    t.texels.set(img.data);
    return t;
  }

  /** The texture itself: the CPU tier has no device object behind it. */
  get texture(): object {
    return this;
  }

  resize(): never {
    throw new TypeError('A CPU texture keeps its size; make a new one with device.texture().');
  }

  /** Every texel as bytes, rows tightly packed, as a WebGPU texture's `read()` gives them. */
  read(options?: CpuReadOptions): Promise<Uint8Array> {
    return this.#ordered('read', options, () => {
      const t = this.#level(options?.mipLevel ?? 0);
      return new Uint8Array(t.buffer.slice(t.byteOffset, t.byteOffset + t.byteLength));
    });
  }

  /** Every channel as a number: a float format as it holds it, `unorm` 0 to 1, `snorm` -1 to 1. */
  readFloats(options?: CpuReadOptions): Promise<Float32Array> {
    const e = this.#e;
    return this.#ordered('readFloats', options, () => {
      if (e !== 'f32' && e !== 'unorm8' && e !== 'snorm8')
        throw new TypeError(
          `readFloats() takes a float, unorm or snorm format; a ${this.format} texture holds integers, which read() gives as bytes.`,
        );
      return Float32Array.from(this.#level(options?.mipLevel ?? 0) as ArrayLike<number>, (v) =>
        decode(e, v),
      );
    });
  }

  #ordered<T>(call: string, options: CpuReadOptions | undefined, take: () => T): Promise<T> {
    try {
      textureTarget(call, this.#shape(), options);
      if (!kernelQueue.busy()) return Promise.resolve(take());
      return kernelQueue.run(async () => take());
    } catch (err) {
      return Promise.reject(err as Error);
    }
  }

  write(data: ArrayBufferView, options?: CpuWriteOptions): void {
    const { bytes, region } = planWrite(this.#shape(), data, options);
    if (!kernelQueue.busy()) {
      this.#put(bytes, region);
      return;
    }
    const copy = bytes.slice();
    void kernelQueue.run(async () => this.#put(copy, region));
  }

  #put(bytes: Uint8Array, region: TextureRegion): void {
    const texel = this.#n * BYTES[this.#e];
    const level = this.#level(region.mipLevel);
    const memory = new Uint8Array(level.buffer, level.byteOffset, level.byteLength);
    const row = region.width * texel;
    for (let y = 0; y < region.height; y++)
      memory.set(
        bytes.subarray(y * row, (y + 1) * row),
        ((region.origin[1] + y) * levelSize(this.width, region.mipLevel) + region.origin[0]) *
          texel,
      );
  }

  #shape(): TextureShape {
    return {
      format: this.format,
      width: this.width,
      height: this.height,
      levels: this.levels,
      layers: 1,
      kind: undefined,
      texel: this.#n * BYTES[this.#e],
      snormRefused: false,
    };
  }

  destroy(): void {
    // Its memory is the garbage collector's.
  }

  #level(level: number): Texels {
    return this.texels.subarray(this.#offsets[level]!, this.#offsets[level + 1]!);
  }

  dimensions(level = 0): [number, number] {
    const l = this.#clamp(level);
    return [levelSize(this.width, l), levelSize(this.height, l)];
  }

  #clamp(level: number): number {
    return Math.min(Math.max(Math.trunc(level) || 0, 0), this.levels - 1);
  }

  load(at: readonly number[], level = 0): number[] {
    const l = this.#clamp(level);
    const [w, h] = this.dimensions(l);
    const x = Math.min(Math.max(Math.trunc(at[0]!), 0), w - 1);
    const y = Math.min(Math.max(Math.trunc(at[1]!), 0), h - 1);
    const out = [0, 0, 0, 1];
    const base = this.#offsets[l]! + (y * w + x) * this.#n;
    for (let c = 0; c < this.#n; c++)
      out[this.#channel(c)] = decode(this.#e, this.texels[base + c]!);
    return out;
  }

  store(at: readonly number[], value: readonly number[]): void {
    const x = Math.trunc(at[0]!);
    const y = Math.trunc(at[1]!);
    if (!(x >= 0 && y >= 0 && x < this.width && y < this.height)) return;
    const base = (y * this.width + x) * this.#n;
    for (let c = 0; c < this.#n; c++)
      this.texels[base + c] = encode(this.#e, value[this.#channel(c)] ?? 0);
  }

  /** Which shader channel memory channel `c` holds: blue first for `bgra8unorm`. */
  #channel(c: number): number {
    return this.format === 'bgra8unorm' && c !== 3 ? 2 - c : c;
  }
}

export const CPU_MEMORY: unique symbol = Symbol.for('typeshade.cpuMemory') as never;

export interface CpuMemory {
  readonly texture: CpuTexture;
  flush(): Promise<void>;
}

export interface HasCpuMemory {
  readonly width: number;
  readonly height: number;
  readonly format: string;
  [CPU_MEMORY](): Promise<CpuMemory>;
}

export const hasCpuMemory = (v: unknown): v is HasCpuMemory =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as { [CPU_MEMORY]?: unknown })[CPU_MEMORY] === 'function';

/** Whether `v` is a texture of the CPU tier's memory. */
export { isCpuTexture };

function decode(e: Element, v: number): number {
  if (e === 'unorm8') return v / 255;
  if (e === 'snorm8') return Math.max(v / 127, -1);
  return v;
}

function encode(e: Element, v: number): number {
  switch (e) {
    case 'unorm8':
      return Number.isNaN(v) ? 0 : Math.round(Math.min(Math.max(v, 0), 1) * 255);
    case 'snorm8':
      return Number.isNaN(v) ? 0 : Math.round(Math.min(Math.max(v, -1), 1) * 127);
    case 'f32':
      return Math.fround(v);
    default:
      // An integer format keeps the low bits; the typed array wraps the value.
      return Math.trunc(v);
  }
}

/** The CPU tier's `textureLoad`, `textureStore` and `textureDimensions` over a `CpuTexture`, or
 *  undefined when `name` is none of them or its texture is no `CpuTexture`. */
export function cpuTextureCall(name: string, args: readonly CpuValue[]): CpuValue | undefined {
  const t = args[0];
  if (!isCpuTexture(t)) return undefined;
  if (name === 'textureDimensions') return t.dimensions((args[1] as number | undefined) ?? 0);
  if (name === 'textureLoad' || name === 'textureLoadU')
    return t.load(args[1] as number[], (args[2] as number | undefined) ?? 0);
  if (name === 'textureStore') {
    t.store(args[1] as number[], args[2] as number[]);
    return 0;
  }
  return undefined;
}
