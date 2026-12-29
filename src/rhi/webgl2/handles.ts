import type {
  RhiBindEntry,
  RhiBindGroup,
  RhiBindGroupLayout,
  RhiBindLayoutEntry,
  RhiBuffer,
  RhiBufferUsage,
  RhiCanvas,
  RhiSampler,
  RhiShaderModule,
  RhiTexture,
  RhiTextureView,
} from '../rhi.js';
import type { GlFormat } from './format.js';

export interface RebasedEntry {
  readonly native: WebGLBuffer;
  count: number;
  type: number;
  valid: boolean;
}

export class GlBuffer implements RhiBuffer {
  readonly __rhi = 'buffer' as const;
  destroyed = false;
  staleBuffer = true;
  staleTexture = true;
  padded = -1;
  readonly textures = new Map<number, WebGLTexture>();
  first: { readonly native: WebGLBuffer; key: string; count: number } | undefined;
  readonly rebased = new Map<string, RebasedEntry>();

  constructor(
    readonly size: number,
    readonly usage: ReadonlySet<RhiBufferUsage>,
    readonly elem: 'f32' | 'i32' | 'u32',
    readonly bytes: Uint8Array | undefined,
    readonly native: WebGLBuffer | undefined,
    readonly owned: boolean,
  ) {}

  markChanged(): void {
    this.staleBuffer = this.staleTexture = true;
    if (this.first !== undefined) this.first.key = '';
    for (const entry of this.rebased.values()) entry.valid = false;
  }
}

export class GlTexture implements RhiTexture {
  readonly __rhi = 'texture' as const;
  constructor(
    readonly native: WebGLTexture | undefined,
    readonly width: number,
    readonly height: number,
    readonly format: string,
    readonly fmt: GlFormat | undefined,
    readonly screen = false,
    readonly mipLevelCount = 1,
    readonly slices: number | undefined = undefined,
  ) {}
  readonly layers = 1;
  get dimension(): '2d' | '3d' {
    return this.slices === undefined ? '2d' : '3d';
  }
}

export class GlView implements RhiTextureView {
  readonly __rhi = 'view' as const;
  constructor(
    readonly texture: GlTexture,
    readonly baseMipLevel = 0,
    readonly mipLevelCount = 1,
  ) {}
}

export class GlSampler implements RhiSampler {
  readonly __rhi = 'sampler' as const;
  #mip: WebGLSampler | undefined;

  constructor(
    readonly native: WebGLSampler,
    private readonly makeMip: (() => WebGLSampler) | undefined = undefined,
  ) {}

  forLevels(levels: number): WebGLSampler {
    if (levels < 2 || this.makeMip === undefined) return this.native;
    return (this.#mip ??= this.makeMip());
  }
}

export class GlModule implements RhiShaderModule {
  readonly __rhi = 'module' as const;
  constructor(readonly code: string) {}
}

export class GlLayout implements RhiBindGroupLayout {
  readonly __rhi = 'bindlayout' as const;
  constructor(readonly entries: readonly RhiBindLayoutEntry[]) {}
}

export class GlGroup implements RhiBindGroup {
  readonly __rhi = 'bindgroup' as const;
  constructor(readonly entries: ReadonlyMap<number, RhiBindEntry['resource']>) {}
}

export class GlCanvas implements RhiCanvas {
  readonly __rhi = 'canvas' as const;
}
