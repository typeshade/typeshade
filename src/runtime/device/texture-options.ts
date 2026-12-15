import { FORMATS as CPU_BACKEND_FORMATS } from '../../rhi/cpu/format.js';
import { textureKindOf } from '../../rhi/webgl2/format.js';
import { CpuTexture, cpuFormatGap, cpuFormatNames } from '../../core/cpu-texture.js';
import type { Texture, TextureOptions } from '../resources.js';
import { textureView } from '../texture-view.js';
import { mipLevelCountOf } from '../texture-mips.js';
import { mipPlanOf } from '../../core/mip-format.js';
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

export function kernelOnlyTexture(
  at: string,
  tier: Tier,
  made: TextureOptions,
): CpuTexture | undefined {
  if (framesHold(tier, made.format)) return undefined;
  const gap = cpuFormatGap(made.format);
  if (gap !== undefined)
    throw new TypeError(
      tier === 'cpu'
        ? `${at}: ${gap}.`
        : `${at}: a ${made.format} texture is not supported yet on the ${tier} tier (Rule 11.11); a kernel call holds it in CPU memory, which holds ${cpuFormatNames()}.`,
    );
  if (made.size.length === 3 || made.dimension === '3d' || (made.sampleCount ?? 1) !== 1)
    throw new TypeError(
      `${at}: a layered, 3D or multisampled texture is not supported yet on the ${tier} tier.`,
    );
  const texture = new CpuTexture(
    made.size[0],
    made.size[1],
    made.format,
    undefined,
    mipLevelCountOf(made),
  );
  Object.defineProperties(texture, {
    mipLevelCount: { value: texture.levels },
    view: {
      value: (options?: Parameters<Texture['view']>[0]) => textureView(texture as never, options),
    },
    generateMipmaps: {
      value: () => {
        const plan = mipPlanOf(made.format);
        throw new TypeError(
          typeof plan === 'string'
            ? plan
            : `generateMipmaps(): a ${made.format} texture is not supported yet on the ${tier} tier (Rule 11.11).`,
        );
      },
    },
  });
  return texture;
}
