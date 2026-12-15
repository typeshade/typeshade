// The resources the program runtime makes (Rule 11.11): a `Texture` (change 0025, #204's image) and a
// `Sampler`. Each is made by the runtime or wraps the host's own object, so a host that writes
// WebGPU beside the runtime binds the same texture both ways.

import type { CompareFunction } from './program.js';
import type {
  RhiDevice,
  RhiSampler,
  RhiTexture,
  RhiTextureUsage,
  RhiTextureView,
} from '../rhi/rhi.js';
import { DEVICE_VIEW } from '../core/host-entry.js';
import { kernelQueue } from '../core/resident.js';
import { planWrite, textureTarget, type TextureShape } from '../core/texture-write.js';
import { refuseUnknownSamplerKey, refuseUnknownTextureKey } from './option-keys.js';
import { layoutOf, type Layout } from './texture-layout.js';
import { compressedFormatOf } from '../rhi/compressed/formats.js';

/** What `rt.texture()` makes. `format` is any `GPUTextureFormat` the device can render to or
 *  sample: `rgba8unorm`, `rgba16float`, `depth24plus`, `r32float`. */
export interface TextureOptions {
  /** `[width, height]`, or `[width, height, layers]` for an array or a 3D texture. */
  readonly size: readonly [number, number] | readonly [number, number, number];
  readonly format: string;
  /** `'2d'` (the default) or `'3d'`. A texture is a render target and a sampled texture at once,
   *  and one with a single sample can be copied to and from. */
  readonly dimension?: '2d' | '3d' | undefined;
  /** 4 for a multisampled render target; 1, the default, otherwise. */
  readonly sampleCount?: number | undefined;
  /** Add `STORAGE_BINDING`, for a storage texture an entry writes. */
  readonly storage?: boolean | undefined;
}

/**
 * A texture the runtime binds by name and renders into: a sampled texture, a render target, a
 * depth or shadow map. It lives until `destroy()`, and `resize()` gives it a new size, keeping
 * its format. `texture` is the `GPUTexture` itself, for the host's own WebGPU.
 */
export interface Texture {
  /** Escape hatch (Rule 11.17): the `GPUTexture` or `WebGLTexture` the texture holds. */
  readonly texture: object;
  readonly format: string;
  readonly width: number;
  readonly height: number;
  /** Replace the texture with one of this size. What it held is gone. */
  resize(width: number, height: number): void;
  /**
   * Write texels into one layer and one mip level. `layer` and `mipLevel` are 0 when omitted.
   * `origin` is `[x, y]` in texels of that level, `[0, 0]` when omitted. `size` is `[width, height]`,
   * and when omitted it is the rest of the level from `origin`.
   *
   * `data` is the texels' bytes in the layout `read()` gives: rows tightly packed, the top row
   * first, as many bytes to a texel as the format has, channels in the format's order. Its
   * `byteLength` is `width × height × bytes of a texel`, exactly. The runtime reads a typed array
   * from its `byteOffset` for its `byteLength` and ignores its element type. It copies `data` at
   * the call, so the host may reuse its array when `write()` returns.
   *
   * A write is ordered as a read is: a frame or a call submitted after it sees the bytes, one
   * submitted before it sees what the texture held, and a `read()` started after it reads them.
   * It writes the uncompressed colour formats of a 2D or 2D-array texture. A 3D texture, a
   * multisampled texture, `depth32float` and a format with no byte layout here reject. The
   * WebGL2 tier makes a texture of one layer, so a `layer` past 0 rejects there, and a texture
   * made by `device.texture()` has one mip level, so a `mipLevel` past 0 rejects; a texture that
   * wraps the host's own `GPUTexture` has the levels of that object.
   *
   * A write that waits in the queue behind earlier calls, and then fails, leaves its error on
   * the texture: the next `read()` or `readFloats()` of the texture rejects with it, once.
   * @throws `TypeError` for a region, a layer, a level or data that does not fit, and for a
   *   texture that was destroyed.
   */
  write(
    data: ArrayBufferView,
    options?: {
      readonly layer?: number;
      readonly mipLevel?: number;
      readonly origin?: readonly [number, number];
      readonly size?: readonly [number, number];
    },
  ): void;
  /**
   * Read every texel back as bytes: rows tightly packed, as many bytes to a texel as the format
   * has, its channels in the format's order (a `bgra8unorm` texel is blue, green, red, alpha).
   * Any uncompressed colour format is read, and `depth32float`; a compressed format and the other
   * depth and stencil formats reject with a `TypeError`. `layer` is the layer of an array texture
   * and `mipLevel` the level; both are 0 when omitted. A 3D texture gives its first slice, and a
   * `layer` past 0 of a 3D texture rejects with a `TypeError`. A texture that
   * `device.texture()` makes has one level and, on the WebGL2 tier, one layer, so a `mipLevel`
   * past 0 rejects, and so does a `layer` past 0 there.
   *
   * A read reads what was submitted before the call. Its copy is recorded and submitted before
   * `read()` awaits anything, so the queue runs it after every submit made before the call and
   * before every one made after: a frame submitted while the read is pending draws after the
   * copy, and the bytes are the texture as it was. `frame.submit()` and `rt.submit()` hand the
   * queue their commands before their own first `await`, so a frame counts as submitted from that
   * call and not from the moment its promise resolves; a frame recorded and not yet submitted is
   * not read.
   */
  read(options?: { readonly layer?: number; readonly mipLevel?: number }): Promise<Uint8Array>;
  /**
   * Read every texel back as numbers: a `Float32Array` of the texels' channels in the order and
   * with the packing `read()` gives, one number to each channel of each texel. A float format is
   * decoded (a half float exactly), a `unorm` one gives 0 to 1, an `snorm` one -1 to 1, and
   * `depth32float` its depth. An sRGB format gives the numbers it stores, as `read()`'s bytes
   * hold them, not the linear values a shader reads. An integer format rejects with a `TypeError`
   * that names `read()`, which gives its bytes.
   *
   * It reads what `read()` reads, and when: the copy is recorded and submitted before
   * `readFloats()` awaits anything. `layer` and `mipLevel` are those of `read()`.
   */
  readFloats(options?: {
    readonly layer?: number;
    readonly mipLevel?: number;
  }): Promise<Float32Array>;
  destroy(): void;
}

/** What `rt.sampler()` makes. */
export interface SamplerOptions {
  /** How it magnifies, minifies and picks between mip levels: `'linear'` when omitted. */
  readonly filter?: 'nearest' | 'linear' | undefined;
  /** What it reads past an edge, on every axis: `'clamp'` (clamp to the edge) when omitted. */
  readonly address?: 'clamp' | 'repeat' | 'mirror' | undefined;
  /** A comparison sampler, for a depth texture a shadow pass wrote: the comparison it makes. */
  readonly compare?: CompareFunction | undefined;
}

export type SamplerSource =
  SamplerOptions | (object & { readonly [K in keyof SamplerOptions]?: never });

/** A sampler the runtime binds by name. `sampler` is the `GPUSampler` itself. */
export interface Sampler {
  /** Escape hatch (Rule 11.17): the `GPUSampler` or `WebGLSampler` the sampler holds. */
  readonly sampler: object;
}

const ADDRESS = { clamp: 'clamp-to-edge', repeat: 'repeat', mirror: 'mirror-repeat' } as const;

type TextureReadOptions = Parameters<Texture['read']>[0];

export class TextureImpl implements Texture {
  /** The view the call layer binds when a call takes this texture as an image (change 0025). */
  [DEVICE_VIEW](): object {
    return this.view();
  }

  #gpu: RhiTexture;
  #view: RhiTextureView | undefined;
  readonly #owned: boolean;
  readonly #options: TextureOptions | undefined;
  #destroyed = false;
  #failure: { error: unknown } | undefined;

  constructor(
    private readonly device: RhiDevice,
    source: TextureOptions | object,
    private readonly track?: (texture: TextureImpl, live: boolean) => void,
  ) {
    const host = device.fromNative('texture', source);
    if (host !== undefined) {
      this.#gpu = host;
      this.#owned = false;
      this.#options = undefined;
    } else {
      refuseUnknownTextureKey(source);
      this.#options = source as TextureOptions;
      this.#gpu = this.#make(this.#options.size[0], this.#options.size[1]);
      this.#owned = true;
      this.track?.(this, true);
    }
  }

  #make(width: number, height: number): RhiTexture {
    const o = this.#options!;
    const samples = o.sampleCount ?? 1;
    const compressed = compressedFormatOf(o.format) !== undefined;
    const usage: RhiTextureUsage[] = compressed ? ['sampled', 'copy-dst'] : ['render', 'sampled'];
    if (!compressed && samples === 1) usage.push('copy-src', 'copy-dst');
    if (o.storage === true) usage.push('storage');
    return this.device.createTexture({
      size: [width, height, o.size[2] ?? 1],
      format: o.format,
      dimension: o.dimension ?? '2d',
      sampleCount: samples,
      usage,
    });
  }

  get texture(): object {
    return this.device.toNative(this.#gpu);
  }
  get handle(): RhiTexture {
    return this.#gpu;
  }
  get destroyed(): boolean {
    return this.#destroyed;
  }
  get format(): string {
    return this.#gpu.format;
  }
  get width(): number {
    return this.#gpu.width;
  }
  get height(): number {
    return this.#gpu.height;
  }

  /** The view a bind group or a pass attaches. */
  view(): RhiTextureView {
    return (this.#view ??= this.device.createView(this.#gpu));
  }

  resize(width: number, height: number): void {
    if (!this.#owned)
      throw new TypeError(
        'This texture wraps one the host made; resize the host’s texture instead.',
      );
    if (width === this.width && height === this.height) return;
    if (!this.#destroyed) this.device.destroyTexture(this.#gpu);
    this.#gpu = this.#make(width, height);
    this.#view = undefined;
    if (this.#destroyed) {
      this.#destroyed = false;
      this.track?.(this, true);
    }
  }

  async read(options?: TextureReadOptions): Promise<Uint8Array> {
    const bytes = this.#layout('read').bytes;
    const target = textureTarget('read', this.#shape(), options);
    return this.#ordered(() => this.device.readTexture(this.#gpu, bytes, target));
  }

  #ordered<T>(run: () => Promise<T>): Promise<T> {
    const failing = async (): Promise<T> => {
      const failed = this.#failure;
      this.#failure = undefined;
      if (failed !== undefined) throw failed.error as Error;
      return run();
    };
    return kernelQueue.busy() ? kernelQueue.run(failing) : failing();
  }

  write(data: ArrayBufferView, options?: Parameters<Texture['write']>[1]): void {
    if (this.#destroyed)
      throw new TypeError(
        'write(): the texture was destroyed; make a new one with device.texture().',
      );
    const { bytes, region } = planWrite(this.#shape(), data, options);
    const gpu = this.#gpu;
    if (!kernelQueue.busy()) {
      this.device.writeTexture(gpu, bytes, region);
      return;
    }
    const copy = bytes.slice();
    void kernelQueue.run(async () => {
      try {
        this.device.writeTexture(gpu, copy, region);
      } catch (err) {
        this.#failure ??= { error: err };
      }
    });
  }

  #kind(): TextureShape['kind'] {
    const o = this.#options;
    const dimension = o === undefined ? this.#gpu.dimension : o.dimension;
    const samples = o === undefined ? this.#gpu.sampleCount : o.sampleCount;
    return dimension === '3d' ? '3d' : (samples ?? 1) > 1 ? 'multisampled' : undefined;
  }

  #shape(): TextureShape {
    const o = this.#options;
    return {
      format: this.format,
      width: this.width,
      height: this.height,
      levels: this.#gpu.mipLevelCount,
      layers: o === undefined ? undefined : (o.size[2] ?? 1),
      kind: this.#kind(),
      texel: layoutOf(this.format)?.bytes,
      snormRefused: false,
    };
  }

  async readFloats(options?: TextureReadOptions): Promise<Float32Array> {
    const layout = this.#layout('readFloats');
    if (layout.floats === undefined)
      throw new TypeError(
        `readFloats() takes a float, unorm or snorm format and depth32float; a ${this.format} texture holds integers, which read() gives as bytes.`,
      );
    // The copy is recorded and submitted by the call, before this awaits anything.
    const target = textureTarget('readFloats', this.#shape(), options);
    const bytes = await this.#ordered(() =>
      this.device.readTexture(this.#gpu, layout.bytes, target),
    );
    return layout.floats(bytes);
  }

  /** How the texture's format reads back; `who` is the method that asks. */
  #layout(who: string): Layout {
    const layout = layoutOf(this.format);
    if (layout === undefined)
      throw new TypeError(
        `${who}() cannot copy a ${this.format} texture back; it copies every uncompressed colour format and depth32float.`,
      );
    return layout;
  }

  destroy(): void {
    if (!this.#owned || this.#destroyed) return;
    this.#destroyed = true;
    this.track?.(this, false);
    this.device.destroyTexture(this.#gpu);
  }
}

export class SamplerImpl implements Sampler {
  /** The sampler a binding binds. */
  readonly handle: RhiSampler;
  constructor(
    private readonly device: RhiDevice,
    source: SamplerSource | undefined,
  ) {
    if (source !== undefined && !isSamplerOptions(source)) {
      this.handle = device.fromNative('sampler', source)!;
      return;
    }
    const o = (source ?? {}) as SamplerOptions;
    refuseUnknownSamplerKey(o);
    const filter = o.filter ?? 'linear';
    const address = ADDRESS[o.address ?? 'clamp'];
    this.handle = device.createSampler({
      magFilter: filter,
      minFilter: filter,
      mipmapFilter: filter,
      addressModeU: address,
      addressModeV: address,
      addressModeW: address,
      ...(o.compare !== undefined ? { compare: o.compare } : {}),
    });
  }
  get sampler(): object {
    return this.device.toNative(this.handle);
  }
}

/** A plain object is options; a `GPUSampler` is an instance of its own class. */
function isSamplerOptions(o: object): boolean {
  const proto = Object.getPrototypeOf(o) as unknown;
  return proto === Object.prototype || proto === null;
}
