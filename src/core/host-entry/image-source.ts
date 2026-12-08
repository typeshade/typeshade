import { describe } from './layout.js';
import { DEVICE_VIEW } from './device-view.js';

/** An image source a `texture_2d<f32>` takes, with its size. */
export interface Image {
  readonly source: object;
  readonly width: number;
  readonly height: number;
  /** An `ImageData`'s pixels, which WebGPU uploads with `writeTexture`. */
  readonly data?: Uint8ClampedArray;
  /** A program runtime's `Texture`'s view (change 0025): bound as it is, uploaded never. */
  readonly view?: object;
}

const IMAGE_KINDS = [
  'ImageBitmap',
  'ImageData',
  'HTMLImageElement',
  'HTMLCanvasElement',
  'HTMLVideoElement',
  'OffscreenCanvas',
] as const;

export function imageOf(v: unknown): Image | string {
  if (typeof v === 'object' && v !== null && DEVICE_VIEW in v) {
    const t = v as { width: number; height: number; [DEVICE_VIEW](): object };
    return { source: v, width: t.width, height: t.height, view: t[DEVICE_VIEW]() };
  }
  const g = globalThis as unknown as Record<string, (abstract new () => unknown) | undefined>;
  const kind = IMAGE_KINDS.find((k) => g[k] !== undefined && v instanceof g[k]);
  if (kind === undefined) return `got ${describe(v)}, not an image source`;
  const o = v as Record<string, unknown>;
  const [width, height] =
    kind === 'HTMLImageElement'
      ? [o.naturalWidth, o.naturalHeight]
      : kind === 'HTMLVideoElement'
        ? [o.videoWidth, o.videoHeight]
        : [o.width, o.height];
  if (typeof width !== 'number' || typeof height !== 'number' || width === 0 || height === 0)
    return `got a ${kind} of no pixels (${String(width)}x${String(height)}); an image draws once it has loaded`;
  return {
    source: v as object,
    width,
    height,
    ...(kind === 'ImageData' ? { data: o.data as Uint8ClampedArray } : {}),
  };
}

/** A `sampler`'s host value, with its defaults. */
export interface Sampling {
  readonly filter: 'nearest' | 'linear';
  readonly address: 'clamp' | 'repeat' | 'mirror';
}

export function samplingOf(v: unknown): Sampling | string {
  if (v === undefined) return { filter: 'linear', address: 'clamp' };
  if (typeof v !== 'object' || v === null || Array.isArray(v))
    return `got ${describe(v)}; a sampler is { filter?, address? }`;
  const o = v as Record<string, unknown>;
  for (const k of Object.keys(o))
    if (k !== 'filter' && k !== 'address')
      return `got a property "${k}"; a sampler is { filter?, address? }`;
  const filter = o.filter ?? 'linear';
  const address = o.address ?? 'clamp';
  if (filter !== 'nearest' && filter !== 'linear')
    return `got filter ${describe(filter)}; it is 'nearest' or 'linear'`;
  if (address !== 'clamp' && address !== 'repeat' && address !== 'mirror')
    return `got address ${describe(address)}; it is 'clamp', 'repeat' or 'mirror'`;
  return { filter, address };
}
