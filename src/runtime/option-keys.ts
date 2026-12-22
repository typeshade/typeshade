import type { DeviceOptions } from './device/types.js';
import { refuseUnknownKey } from '../core/option-keys.js';
import type { SamplerOptions, TextureOptions } from './resources.js';

const SAMPLER_KEYS: Record<keyof SamplerOptions, true> = {
  filter: true,
  address: true,
  compare: true,
  mipmapFilter: true,
  lodMinClamp: true,
  lodMaxClamp: true,
};

const TEXTURE_KEYS: Record<keyof TextureOptions, true> = {
  size: true,
  format: true,
  dimension: true,
  sampleCount: true,
  storage: true,
  mipLevelCount: true,
};

type KeyOfAny<T> = T extends unknown ? keyof T : never;

const DEVICE_KEYS: Record<KeyOfAny<DeviceOptions>, true> = {
  limits: true,
  features: true,
  poolBytes: true,
  fp64Flavor: true,
  subgroups: true,
  timeBudgetMs: true,
  programs: true,
  console: true,
  consoleBytes: true,
  emit: true,
  prefer: true,
  device: true,
};

export const refuseUnknownSamplerKey = (options: object): void =>
  refuseUnknownKey('device.sampler()', 'SamplerOptions', options, SAMPLER_KEYS);

export const refuseUnknownTextureKey = (options: object): void =>
  refuseUnknownKey('device.texture()', 'TextureOptions', options, TEXTURE_KEYS);

export const refuseUnknownDeviceKey = (options: object): void =>
  refuseUnknownKey('createDevice()', 'DeviceOptions', options, DEVICE_KEYS);
