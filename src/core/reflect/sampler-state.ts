import type { ResourceDeclaration, SamplerState } from '../sampler-declaration.js';

export const SAMPLER_DEFAULTS = {
  magFilter: 'nearest',
  minFilter: 'nearest',
  mipmapFilter: 'nearest',
  addressModeU: 'clamp-to-edge',
  addressModeV: 'clamp-to-edge',
  addressModeW: 'clamp-to-edge',
  lodMinClamp: 0,
  lodMaxClamp: 32,
  maxAnisotropy: 1,
} as const satisfies Omit<SamplerState, 'compare'>;

export const SAMPLER_MEMBERS = [...Object.keys(SAMPLER_DEFAULTS), 'compare'] as const;

export function samplerStateOf(d: ResourceDeclaration): SamplerState {
  const { format: _format, ...given } = d;
  const present = Object.fromEntries(
    Object.entries(given).filter(([, value]) => value !== undefined),
  );
  return { ...SAMPLER_DEFAULTS, ...present };
}
