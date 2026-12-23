import type { Device, DeviceOptions } from './device/types.js';
import { refuseUnknownKey } from '../core/option-keys.js';
import type { SamplerOptions, TextureOptions } from './resources.js';
import type { LoadOptions } from './runtime.js';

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

const LOAD_KEYS: Record<keyof LoadOptions, true> = { console: true };

type FuseOptions = NonNullable<Parameters<Device['fuse']>[1]>;

const FUSE_KEYS: Record<keyof FuseOptions, true> = { chunk: true };

const CHUNK_KEYS: Record<keyof NonNullable<FuseOptions['chunk']>, true> = {
  key: true,
  units: true,
};

export const refuseUnknownLoadKey = (options: object): void =>
  refuseUnknownKey('device.load()', 'LoadOptions', options, LOAD_KEYS);

export const refuseUnknownFuseKey = (at: string, options: object): void =>
  refuseUnknownKey(at, 'the options object', options, FUSE_KEYS);

export const refuseUnknownChunkKey = (at: string, chunk: object): void =>
  refuseUnknownKey(at, 'chunk', chunk, CHUNK_KEYS, 'chunk.');

export const refuseUnknownSamplerKey = (options: object): void =>
  refuseUnknownKey('device.sampler()', 'SamplerOptions', options, SAMPLER_KEYS);

export const refuseUnknownTextureKey = (options: object): void =>
  refuseUnknownKey('device.texture()', 'TextureOptions', options, TEXTURE_KEYS);

export const refuseUnknownDeviceKey = (options: object): void =>
  refuseUnknownKey('createDevice()', 'DeviceOptions', options, DEVICE_KEYS);
