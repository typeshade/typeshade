export interface TextureShape {
  readonly format: string;
  readonly width: number;
  readonly height: number;
  readonly levels: number;
  readonly layers: number | undefined;
  readonly kind: '3d' | 'multisampled' | undefined;
  readonly texel: number | undefined;
  readonly snormRefused: boolean;
  readonly block?:
    { readonly width: number; readonly height: number; readonly bytes: number } | undefined;
}

export interface TextureTarget {
  readonly layer: number;
  readonly mipLevel: number;
}

export interface TextureRegion extends TextureTarget {
  readonly bytesPerRow: number;
  readonly width: number;
  readonly height: number;
  readonly origin: readonly [number, number];
}

export interface TargetOptions {
  readonly layer?: number;
  readonly mipLevel?: number;
}

export const whole = (n: unknown, min: number): n is number =>
  Number.isSafeInteger(n) && (n as number) >= min;

export const levelSize = (size: number, level: number): number => Math.max(1, size >> level);

export function textureTarget(
  call: string,
  t: TextureShape,
  { layer = 0, mipLevel = 0 }: TargetOptions = {},
): TextureTarget {
  if (t.kind === '3d' && layer !== 0)
    throw new TypeError(
      `${call}(): a layer of a 3D texture is not supported yet. A layer of a 3D texture is a depth slice, which this slice does not ${call === 'write' ? 'write' : 'read'}.`,
    );
  const layers = t.kind === '3d' ? 1 : t.layers;
  if (!whole(layer, 0) || (layers !== undefined && layer >= layers))
    throw new TypeError(
      `${call}(): layer ${String(layer)} is not a whole number from 0${layers === undefined ? '' : ` to ${layers - 1}. This texture has ${layers} layer${layers === 1 ? '' : 's'}`}.`,
    );
  if (!whole(mipLevel, 0) || mipLevel >= t.levels)
    throw new TypeError(
      `${call}(): mipLevel ${String(mipLevel)} is not a whole number from 0 to ${t.levels - 1}. This texture has ${t.levels} mip level${t.levels === 1 ? '' : 's'}.`,
    );
  return { layer, mipLevel };
}
