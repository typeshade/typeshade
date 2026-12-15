import type { RhiDevice, RhiSampler } from '../rhi/rhi.js';
import { refuseUnknownSamplerKey } from './option-keys.js';
import type { Sampler, SamplerOptions, SamplerSource } from './resources.js';
import { mipStateOf } from './sampler-options.js';

const ADDRESS = { clamp: 'clamp-to-edge', repeat: 'repeat', mirror: 'mirror-repeat' } as const;

export class SamplerImpl implements Sampler {
  readonly handle: RhiSampler;
  constructor(
    private readonly device: RhiDevice,
    source: SamplerSource | undefined,
  ) {
    if (source !== undefined && !isSamplerOptions(source)) {
      this.handle = device.fromNative('sampler', source)!;
      return;
    }
    const o = (source ?? {}) as SamplerOptions;
    refuseUnknownSamplerKey(o);
    const filter = o.filter ?? 'linear';
    const address = ADDRESS[o.address ?? 'clamp'];
    this.handle = device.createSampler({
      magFilter: filter,
      minFilter: filter,
      ...mipStateOf(o, filter),
      addressModeU: address,
      addressModeV: address,
      addressModeW: address,
      ...(o.compare !== undefined ? { compare: o.compare } : {}),
    });
  }
  get sampler(): object {
    return this.device.toNative(this.handle);
  }
}

function isSamplerOptions(o: object): boolean {
  const proto = Object.getPrototypeOf(o) as unknown;
  return proto === Object.prototype || proto === null;
}
