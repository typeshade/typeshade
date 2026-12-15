import { valueText } from './value-text.js';
import type { RhiFilter } from '../rhi/rhi.js';
import type { SamplerOptions } from './resources.js';

const lod = (key: string, v: unknown): number | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0)
    throw new TypeError(
      `device.sampler() takes ${key} as a number of 0 or more; got ${valueText(v)}.`,
    );
  return v;
};

export function mipStateOf(
  o: SamplerOptions,
  filter: RhiFilter,
): {
  readonly mipmapFilter: RhiFilter;
  readonly lodMinClamp?: number;
  readonly lodMaxClamp?: number;
} {
  const mip = o.mipmapFilter ?? filter;
  if (mip !== 'nearest' && mip !== 'linear')
    throw new TypeError(
      `device.sampler() takes ${o.mipmapFilter === undefined ? 'filter' : 'mipmapFilter'} "nearest" or "linear"; got ${valueText(mip)}.`,
    );
  const min = lod('lodMinClamp', o.lodMinClamp);
  const max = lod('lodMaxClamp', o.lodMaxClamp);
  if ((min ?? 0) > (max ?? 32))
    throw new TypeError(
      `device.sampler() takes lodMinClamp no more than lodMaxClamp; got ${min ?? 0} and ${max ?? 32}.`,
    );
  return {
    mipmapFilter: mip,
    ...(min !== undefined ? { lodMinClamp: min } : {}),
    ...(max !== undefined ? { lodMaxClamp: max } : {}),
  };
}
