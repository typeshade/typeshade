import { FORMATS as CPU_BACKEND_FORMATS } from '../../rhi/cpu/format.js';
import { textureKindOf } from '../../rhi/webgl2/format.js';
import type { Tier } from '../../core/tiers.js';

export function checkTextureOptions(at: string, options: unknown): boolean {
  if (typeof options !== 'object' || options === null)
    throw new TypeError(`${at}: takes an options object, { size: [width, height], format }.`);
  const proto = Object.getPrototypeOf(options) as unknown;
  if (proto !== Object.prototype && proto !== null) return false;
  const { size, format, storage, dimension, sampleCount } = options as Record<string, unknown>;
  if (
    !Array.isArray(size) ||
    (size.length !== 2 && size.length !== 3) ||
    !size.every((n) => Number.isSafeInteger(n) && n >= 1)
  )
    throw new TypeError(
      `${at}: size takes [width, height] or [width, height, layers], whole numbers of 1 or more.`,
    );
  if (typeof format !== 'string' || format === '')
    throw new TypeError(`${at}: format takes a WebGPU texture format, such as "rgba8unorm".`);
  if (storage !== undefined && typeof storage !== 'boolean')
    throw new TypeError(`${at}: storage takes true or false.`);
  if (dimension !== undefined && dimension !== '2d' && dimension !== '3d')
    throw new TypeError(`${at}: dimension takes "2d" or "3d".`);
  if (sampleCount !== undefined && sampleCount !== 1 && sampleCount !== 4)
    throw new TypeError(`${at}: sampleCount takes 1 or 4.`);
  return true;
}

export function framesHold(tier: Tier, format: string): boolean {
  if (tier === 'cpu') return CPU_BACKEND_FORMATS[format] !== undefined;
  if (tier === 'webgl2') return textureKindOf(format) !== undefined;
  return true;
}
