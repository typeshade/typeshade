import { CPU_MEMORY, CpuTexture, type CpuMemory } from '../../core/cpu-texture.js';
import { describe } from '../../core/host-entry.js';
import { levelSize, textureTarget, type TextureShape } from '../../core/texture-target.js';
import { kernelQueue } from '../../core/resident.js';
import { refuseUnknownTextureKey } from '../option-keys.js';
import type { Texture, TextureOptions, TextureView } from '../resources.js';
import { layoutOf } from '../texture-layout.js';
import { checkResize, mipLevelCountOf } from '../texture-mips.js';
import { partFor } from '../parts.js';
import '../parts/all.js';
import { blockOf } from '../texture-shape.js';
import { textureView } from '../texture-view.js';
import type { RhiDevice, RhiTexture } from '../../rhi/rhi.js';
import { textureKindOf } from '../../rhi/webgl2/format.js';
import type { GlTextureKind } from '../../rhi/webgl2/types.js';
import type { GlDrawing } from './drawing.js';

type TextureReadOptions = Parameters<Texture['read']>[0];

export class GlTextureImpl implements Texture {
  #tex: RhiTexture;
  #failure: { readonly error: unknown } | undefined;
  #destroyed = false;
  #w: number;
  #h: number;
  readonly #slices: number | undefined;
  readonly #kind: GlTextureKind;
  readonly #storage: boolean;
  readonly #levels: number;

  constructor(
    private readonly d: GlDrawing,
    options: TextureOptions | object,
    private readonly track?: (texture: GlTextureImpl, live: boolean) => void,
  ) {
    const o = options as TextureOptions;
    if (
      typeof o !== 'object' ||
      o === null ||
      !Array.isArray(o.size) ||
      typeof o.format !== 'string'
    )
      throw new TypeError(
        `texture() on WebGL2 takes { size, format }; got ${describe(options)}. A host's own texture is bound as it is, not wrapped.`,
      );
    refuseUnknownTextureKey(o);
    const volume = o.dimension === '3d';
    if (!volume && ((o.dimension ?? '2d') !== '2d' || (o.size[2] ?? 1) !== 1))
      throw new TypeError(
        'texture(): an array or a 1D texture is not supported yet on the WebGL2 tier (Rule 11.11); it makes a 2D texture of one layer or a 3D texture.',
      );
    if ((o.sampleCount ?? 1) !== 1)
      throw new TypeError(
        'texture(): a multisampled texture is not supported yet on the WebGL2 tier (Rule 10.5, Rule 11.11).',
      );
    const kind = textureKindOf(o.format);
    if (kind === undefined)
      throw new TypeError(`texture(): ${o.format} is not supported yet on WebGL2 (Rule 11.11).`);
    this.#levels = mipLevelCountOf(o);
    this.format = o.format;
    this.#kind = kind;
    this.#storage = o.storage === true;
    this.#w = o.size[0];
    this.#h = o.size[1];
    this.#slices = volume ? (o.size[2] ?? 1) : undefined;
    this.#tex = this.#make();
    this.track?.(this, true);
  }

  readonly format: string;

  #make(): RhiTexture {
    return this.d.rhi.createTexture({
      size: [this.#w, this.#h, this.#slices ?? 1],
      format: this.format,
      dimension: this.viewDimension,
      mipLevelCount: this.#levels,
      usage:
        blockOf(this.format) !== undefined
          ? ['sampled', 'copy-dst']
          : [
              'render',
              'sampled',
              'copy-src',
              'copy-dst',
              ...(this.#storage ? ['storage' as const] : []),
            ],
    });
  }

  get texture(): object {
    return this.d.rhi.toNative(this.#tex);
  }
  get handle(): RhiTexture {
    return this.#tex;
  }
  get rhi(): RhiDevice {
    return this.d.rhi;
  }
  get width(): number {
    return this.#w;
  }
  get height(): number {
    return this.#h;
  }
  get depth(): number {
    return this.#slices ?? 1;
  }
  get viewDimension(): '2d' | '3d' {
    return this.#slices === undefined ? '2d' : '3d';
  }
  get destroyed(): boolean {
    return this.#destroyed;
  }
  get kind(): GlTextureKind {
    return this.#kind;
  }
  get mipLevelCount(): number {
    return this.#tex.mipLevelCount;
  }

  view(options?: Parameters<Texture['view']>[0]): TextureView {
    return textureView(this, options);
  }

  resize(width: number, height: number): void {
    if (width === this.#w && height === this.#h) return;
    checkResize(width, height, this.#levels);
    const old = this.#tex;
    this.#w = width;
    this.#h = height;
    this.#tex = this.#make();
    if (this.#destroyed) {
      this.#destroyed = false;
      this.track?.(this, true);
    } else kernelQueue.whenIdle(() => this.d.rhi.destroyTexture(old));
  }

  write(data: ArrayBufferView, options?: Parameters<Texture['write']>[1]): void {
    if (this.#destroyed)
      throw new TypeError(
        'write(): the texture was destroyed; make a new one with device.texture().',
      );
    partFor('textureWrite', 'write()').queued({
      shape: this.#shape(),
      data,
      options,
      device: this.d.rhi,
      texture: this.#tex,
      fail: (error) => (this.#failure ??= { error }),
    });
  }

  #shape(): TextureShape {
    return {
      format: this.format,
      width: this.#w,
      height: this.#h,
      levels: this.#tex.mipLevelCount,
      layers: this.depth,
      kind: this.#slices === undefined ? undefined : '3d',
      texel: layoutOf(this.format)?.bytes,
      snormRefused: blockOf(this.format) === undefined && /snorm$/.test(this.format),
      block: blockOf(this.format),
    };
  }

  generateMipmaps(): void {
    if (this.#destroyed)
      throw new TypeError(
        'generateMipmaps(): the texture was destroyed; make a new one with device.texture().',
      );
    partFor('mipmaps', 'generateMipmaps()').now(
      this.d.rhi,
      () => this.#tex,
      (error) => (this.#failure ??= { error }),
    );
  }

  read(options?: TextureReadOptions): Promise<Uint8Array> {
    try {
      return this.#read('read', options);
    } catch (err) {
      return Promise.reject(err as Error);
    }
  }

  readFloats(options?: TextureReadOptions): Promise<Float32Array> {
    try {
      const layout = layoutOf(this.format);
      if (layout?.floats === undefined)
        throw new TypeError(
          layout === undefined
            ? `readFloats() cannot copy a ${this.format} texture back; it copies every uncompressed colour format and depth32float.`
            : `readFloats() takes a float, unorm or snorm format and depth32float; a ${this.format} texture holds integers, which read() gives as bytes.`,
        );
      const floats = layout.floats;
      return this.#read('readFloats', options).then((bytes) => floats(bytes));
    } catch (err) {
      return Promise.reject(err as Error);
    }
  }

  #read(who: string, options: TextureReadOptions): Promise<Uint8Array> {
    const layout = layoutOf(this.format);
    if (layout === undefined || (this.#kind === 'depth' && this.format !== 'depth32float'))
      throw new TypeError(
        `${who}() cannot copy a ${this.format} texture back; it copies every uncompressed colour format and depth32float.`,
      );
    if (/snorm$/.test(this.format))
      throw new TypeError(
        `${who}(): a ${this.format} texture is not supported yet on the WebGL2 tier, as a target or as a read-back (Rule 11.11).`,
      );
    const tex = this.#tex;
    const target = textureTarget(who, this.#shape(), options);
    return kernelQueue.run(() => {
      const failed = this.#failure;
      this.#failure = undefined;
      if (failed !== undefined) return Promise.reject(failed.error as Error);
      return this.d.rhi.readTexture(tex, layout.bytes, target);
    });
  }

  async [CPU_MEMORY](): Promise<CpuMemory> {
    if (this.#slices !== undefined)
      throw new TypeError(
        "A 3D texture is not supported yet as a kernel function's texture, which is 2D (Rule 8.23).",
      );
    const layout = layoutOf(this.format);
    const tex = this.#tex;
    const [w, h] = [this.#w, this.#h];
    const levels = tex.mipLevelCount;
    const texture = new CpuTexture(w, h, this.format, undefined, levels);
    const texel = layout?.bytes ?? 4;
    const at = (level: number): number => {
      let offset = 0;
      for (let l = 0; l < level; l++) offset += levelSize(w, l) * levelSize(h, l) * texel;
      return offset;
    };
    const memory = new Uint8Array(texture.texels.buffer);
    if (layout !== undefined)
      for (let l = 0; l < levels; l++)
        memory.set(
          await this.d.rhi.readTexture(tex, layout.bytes, { layer: 0, mipLevel: l }),
          at(l),
        );
    const flush = (): Promise<void> => {
      for (let l = 0; l < levels; l++) {
        const [lw, lh] = [levelSize(w, l), levelSize(h, l)];
        this.d.rhi.writeTexture(tex, memory.subarray(at(l), at(l) + lw * lh * texel), {
          bytesPerRow: lw * texel,
          width: lw,
          height: lh,
          mipLevel: l,
        });
      }
      return Promise.resolve();
    };
    return { texture, flush };
  }

  destroy(): void {
    if (this.#destroyed) return;
    this.#destroyed = true;
    this.track?.(this, false);
    const t = this.#tex;
    kernelQueue.whenIdle(() => this.d.rhi.destroyTexture(t));
  }
}
