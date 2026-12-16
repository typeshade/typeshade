// The resources the program runtime makes (Rule 11.11): a `Texture` (change 0025, #204's image) and a
// `Sampler`. Each is made by the runtime or wraps the host's own object, so a host that writes
// WebGPU beside the runtime binds the same texture both ways.

import type { CompareFunction } from './program.js';
import type { RhiDevice, RhiTexture, RhiTextureUsage, RhiTextureView } from '../rhi/rhi.js';
import { DEVICE_VIEW } from '../core/host-entry.js';
import { kernelQueue } from '../core/resident.js';
import { planWrite, textureTarget, type TextureShape } from '../core/texture-write.js';
import { refuseUnknownTextureKey } from './option-keys.js';
import { textureGpus } from '../core/device-mismatch.js';
import { layoutOf, type Layout } from './texture-layout.js';
import { checkResize, mipLevelCountOf } from './texture-mips.js';
import { shapeOf } from './texture-shape.js';
import { generateMipmapsNow } from './texture-mipmaps.js';
import { textureView } from './texture-view.js';
import { refuseOnProgramRuntime } from './compressed-texture.js';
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
  /** The number of mip levels: 1 when omitted. Level n of a texture is `max(1, size >> n)` on each
   *  side, and the count is a whole number from 1 to `floor(log2(max(width, height))) + 1`. A
   *  multisampled texture has 1. A layered or 3D texture with more than 1 is not supported yet. */
  readonly mipLevelCount?: number | undefined;
}

/** A range of the mip levels of a `Texture`, from `texture.view()`. */
export interface TextureView {
  readonly texture: Texture;
  readonly baseMipLevel: number;
  readonly mipLevelCount: number;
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
  /** The number of mip levels the texture holds, 1 for a texture made without `mipLevelCount`. */
  readonly mipLevelCount: number;
  /**
   * A range of this texture's mip levels: `baseMipLevel` (0 when omitted) and `mipLevelCount` (the
   * levels from `baseMipLevel` to the last, when omitted). A range that passes the texture's levels
   * throws a `TypeError`. A sampled binding takes a view of any range. A storage binding and a pass
   * target take a view of exactly one level, and the pass has the size of that level.
   */
  view(options?: { readonly baseMipLevel?: number; readonly mipLevelCount?: number }): TextureView;
  /** Replace the texture with one of this size, keeping its format and its `mipLevelCount`. What it
   *  held is gone. A size that holds fewer mip levels than the texture has throws a `TypeError`. */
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
   * It writes the uncompressed colour formats of a 2D or 2D-array texture, and the blocks of a
   * compressed format (change 0186): `origin` and `size` are multiples of the block, or the region
   * reaches the edge of the level, and `data` holds the whole blocks of the region, row by row.
   * A 3D texture, a multisampled texture, `depth32float` and a format with no byte layout here
   * reject. The WebGL2 tier makes a texture of one layer, so a `layer` past 0 rejects there, and
   * a `mipLevel` past the texture's `mipLevelCount` rejects; a texture that wraps the host's own
   * `GPUTexture` has the levels of that object.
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
   * `device.texture()` makes has `mipLevelCount` levels and, on the WebGL2 tier, one layer, so a
   * `mipLevel` past the last level rejects, and so does a `layer` past 0 there.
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
  /**
   * Fill mip levels 1 and up from level 0, each level from the one before it, on every tier. A
   * level has `max(1, floor(size / 2))` texels on each side. Each texel of a level is the mean of
   * the texels of the level before it that it covers, taken on each axis alone: 1 texel where the
   * level before has 1, 2 where it is even, and 3 where it is odd, so that every texel is read. An
   * `r8unorm`, `rg8unorm`, `rgba8unorm`, `bgra8unorm` or `rgb10a2unorm` texture gets the same
   * bytes on every tier: the mean of the stored integers, rounded half up. The other colour
   * formats (sRGB, 16-bit and 32-bit float, `rg11b10ufloat`) get the mean of the values a shader
   * reads, which can differ in the last bit between tiers.
   *
   * It makes its own frame and submits it, as `read()` submits its copy: a frame that draws level
   * 0 and is not yet submitted is not seen. To order it with a frame's passes, call
   * `frame.generateMipmaps(texture)`. A texture of one level has nothing to fill, and after the
   * format check the call does nothing.
   * @throws `TypeError` for a texture that was destroyed, and for a format the blit cannot draw
   *   into: snorm, integer, depth, stencil and compressed formats; a 16-bit float format on a WebGL2
   *   context that has neither `EXT_color_buffer_float` nor `EXT_color_buffer_half_float`; a 32-bit
   *   float format or `rg11b10ufloat` on a WebGL2 context without `EXT_color_buffer_float`; and
   *   `rg11b10ufloat` on a WebGPU device without the feature `rg11b10ufloat-renderable`.
   */
  generateMipmaps(): void;
  destroy(): void;
}

/** What `rt.sampler()` makes. */
export interface SamplerOptions {
  /** How it magnifies and minifies, and by default picks between mip levels: `'linear'` when
   *  omitted. */
  readonly filter?: 'nearest' | 'linear' | undefined;
  /** What it reads past an edge, on every axis: `'clamp'` (clamp to the edge) when omitted. */
  readonly address?: 'clamp' | 'repeat' | 'mirror' | undefined;
  /** A comparison sampler, for a depth texture a shadow pass wrote: the comparison it makes. */
  readonly compare?: CompareFunction | undefined;
  /** How it picks between mip levels: the value of `filter` when omitted (WebGPU's own default is
   *  `'nearest'`). */
  readonly mipmapFilter?: 'nearest' | 'linear' | undefined;
  /** The lowest mip level a sample reads: a number of 0 or more, 0 when omitted. */
  readonly lodMinClamp?: number | undefined;
  /** The highest mip level a sample reads: a number of 0 or more, 32 when omitted. It may not be
   *  lower than `lodMinClamp`. */
  readonly lodMaxClamp?: number | undefined;
}

export type SamplerSource =
  SamplerOptions | (object & { readonly [K in keyof SamplerOptions]?: never });

/** A sampler the runtime binds by name. `sampler` is the `GPUSampler` itself. */
export interface Sampler {
  /** Escape hatch (Rule 11.17): the `GPUSampler` or `WebGLSampler` the sampler holds. */
  readonly sampler: object;
}

type TextureReadOptions = Parameters<Texture['read']>[0];

export class TextureImpl implements Texture {
  /** The view the call layer binds when a call takes this texture as an image (change 0025). */
  [DEVICE_VIEW](): object {
    return this.rhiView();
  }

  #gpu: RhiTexture;
  #view: RhiTextureView | undefined;
  readonly #ranges = new Map<string, RhiTextureView>();
  readonly #owned: boolean;
  readonly #options: TextureOptions | undefined;
  readonly #levels: number;
  #destroyed = false;
  #failure: { error: unknown } | undefined;

  constructor(
    private readonly device: RhiDevice,
    source: TextureOptions | object,
    private readonly track?: (texture: TextureImpl, live: boolean) => void,
  ) {
    if (device.native !== null) textureGpus.set(this, device.native);
    const host = device.fromNative('texture', source);
    if (host !== undefined) {
      this.#gpu = host;
      this.#owned = false;
      this.#options = undefined;
      this.#levels = 1;
    } else {
      refuseOnProgramRuntime(source as TextureOptions);
      refuseUnknownTextureKey(source);
      this.#options = source as TextureOptions;
      this.#levels = mipLevelCountOf(this.#options);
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
      mipLevelCount: this.#levels,
      usage,
    });
  }

  get texture(): object {
    return this.device.toNative(this.#gpu);
  }
  get handle(): RhiTexture {
    return this.#gpu;
  }
  get rhi(): RhiDevice {
    return this.device;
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
  get mipLevelCount(): number {
    return this.#gpu.mipLevelCount;
  }

  view(options?: Parameters<Texture['view']>[0]): TextureView {
    return textureView(this, options);
  }

  /** The view a bind group or a pass attaches. */
  rhiView(range?: { baseMipLevel: number; mipLevelCount: number }): RhiTextureView {
    if (range === undefined || (range.baseMipLevel === 0 && range.mipLevelCount === this.#levels))
      return (this.#view ??= this.device.createView(this.#gpu));
    const key = `${range.baseMipLevel}+${range.mipLevelCount}`;
    let view = this.#ranges.get(key);
    if (view === undefined)
      this.#ranges.set(key, (view = this.device.createView(this.#gpu, range)));
    return view;
  }

  resize(width: number, height: number): void {
    if (!this.#owned)
      throw new TypeError(
        'This texture wraps one the host made; resize the host’s texture instead.',
      );
    if (width === this.width && height === this.height) return;
    checkResize(width, height, this.#levels);
    if (!this.#destroyed) this.device.destroyTexture(this.#gpu);
    this.#gpu = this.#make(width, height);
    this.#view = undefined;
    this.#ranges.clear();
    if (this.#destroyed) {
      this.#destroyed = false;
      this.track?.(this, true);
    }
  }

  generateMipmaps(): void {
    if (this.#destroyed)
      throw new TypeError(
        'generateMipmaps(): the texture was destroyed; make a new one with device.texture().',
      );
    generateMipmapsNow(
      this.device,
      () => this.#gpu,
      (error) => (this.#failure ??= { error }),
    );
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

  #shape(): TextureShape {
    return shapeOf(this.#gpu, this.#options);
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

export { SamplerImpl } from './sampler-impl.js';
