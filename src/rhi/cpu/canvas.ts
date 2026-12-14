import type { RhiCanvas, RhiTexture } from '../rhi.js';
import { FORMATS, type Format } from './format.js';
import { levelOffsets, levelSize } from './mip.js';

export class CpuTexture implements RhiTexture {
  readonly __rhi = 'texture';
  readonly bytes: Uint8Array;
  readonly kind: Format;
  readonly levelOffsets: readonly number[];
  destroyed = false;
  constructor(
    readonly width: number,
    readonly height: number,
    readonly layers: number,
    readonly format: string,
    readonly canvas?: CpuCanvas,
    readonly mipLevelCount = 1,
  ) {
    const kind = FORMATS[format];
    if (kind === undefined)
      throw new TypeError(`Texture format "${format}" is not supported yet on the CPU tier.`);
    this.kind = kind;
    this.levelOffsets = levelOffsets(width, height, layers, kind.bytes, mipLevelCount);
    this.bytes = new Uint8Array(this.levelOffsets[mipLevelCount]!);
  }

  levelTarget(view: { baseMipLevel: number; mipLevelCount: number }): CpuTexture {
    if (view.mipLevelCount !== 1)
      throw new TypeError('A view of more than one mip level is not a render attachment.');
    const level = view.baseMipLevel;
    if (level === 0 && this.mipLevelCount === 1) return this;
    const width = this.levelWidth(level);
    const height = this.levelHeight(level);
    const start = this.levelOffsets[level];
    return Object.create(this, {
      width: { value: width },
      height: { value: height },
      mipLevelCount: { value: 1 },
      levelOffsets: { value: [0, width * height * this.layers * this.kind.bytes] },
      bytes: { value: this.bytes.subarray(start, this.levelOffsets[level + 1]) },
    }) as CpuTexture;
  }

  levelWidth(level: number): number {
    return levelSize(this.width, level);
  }

  levelHeight(level: number): number {
    return levelSize(this.height, level);
  }
}

interface Context2d {
  readonly canvas: { readonly width: number; readonly height: number };
  createImageData(width: number, height: number): { readonly data: Uint8ClampedArray };
  putImageData(image: object, x: number, y: number): void;
}

export const isContext2d = (v: object): v is Context2d => {
  const c = v as Partial<Context2d>;
  return (
    typeof c.putImageData === 'function' &&
    typeof c.createImageData === 'function' &&
    typeof c.canvas === 'object'
  );
};

export class CpuCanvas implements RhiCanvas {
  readonly __rhi = 'canvas';
  texture: CpuTexture | undefined;
  constructor(readonly context: Context2d) {}
}

export function present(c: CpuCanvas): void {
  const t = c.texture;
  if (t === undefined) return;
  const image = c.context.createImageData(t.width, t.height);
  image.data.set(t.bytes);
  c.context.putImageData(image, 0, 0);
}
