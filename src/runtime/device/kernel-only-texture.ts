import { FORMATS as CPU_BACKEND_FORMATS } from '../../rhi/cpu/format.js';
import { textureKindOf } from '../../rhi/webgl2/format.js';
import { CpuTexture, cpuFormatGap, cpuFormatNames } from '../../core/cpu-texture.js';
import type { Texture, TextureOptions } from '../resources.js';
import { textureView } from '../texture-view.js';
import { mipLevelCountOf } from '../texture-mips.js';
import { mipPlanOf } from '../../core/mip-format.js';
import type { Tier } from '../../core/tiers.js';

function framesHold(tier: Tier, format: string): boolean {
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
