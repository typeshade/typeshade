// Verifies: Rule 11.11.

import { describe, expect, it } from 'bun:test';
import { recordingRhi } from '../rhi/recording-rhi.js';
import { fakeGl } from '../rhi/webgl2-fake-gl.js';
import { GlDrawing } from './gl-draw/drawing.js';
import { GlSamplerImpl } from './gl-draw/sampler.js';
import { GlTextureImpl } from './gl-draw/texture.js';
import { SamplerImpl, TextureImpl, type TextureOptions } from './resources.js';
import { createDevice, type Device } from './device.js';

const typeProbes = (device: Device): void => {
  // @ts-expect-error addressMode is WebGPU's name; the option is address
  device.sampler({ addressMode: 'repeat' });
  device.sampler({ address: 'repeat' });
  device.sampler({ filter: 'linear', mipmapFilter: 'nearest', lodMinClamp: 0, lodMaxClamp: 8 });
  // @ts-expect-error address takes 'clamp', 'repeat' or 'mirror'
  device.sampler({ address: 'mirrored' });
  // @ts-expect-error mipmapFilter takes 'nearest' or 'linear'
  device.sampler({ mipmapFilter: 'trilinear' });
  // @ts-expect-error compare takes a comparison function
  device.sampler({ compare: 'smaller' });
  // @ts-expect-error lodMaxClamp is a number
  device.sampler({ lodMaxClamp: 'max' });
  // @ts-expect-error the key is mipmapFilter
  device.sampler({ mipFilter: 'linear' });
  device.sampler();
  device.sampler({ label: 'host' } as object);
  const levels: TextureOptions = { size: [4, 4], format: 'rgba8unorm', mipLevelCount: 3 };
  // @ts-expect-error mipLevelCount is a number, with no 'full' shortcut
  const full: TextureOptions = { size: [4, 4], format: 'rgba8unorm', mipLevelCount: 'full' };
  // @ts-expect-error the key is mipLevelCount
  const misspelled: TextureOptions = { size: [4, 4], format: 'rgba8unorm', mipLevels: 3 };
  const storage: TextureOptions = { size: [4, 4], format: 'rgba8unorm', storage: true };
  void [levels, full, misspelled, storage];
};
void typeProbes;

const SAMPLER_SENTENCE =
  'device.sampler() sets addressMode, which SamplerOptions does not take; SamplerOptions takes the keys filter, address, compare, mipmapFilter, lodMinClamp and lodMaxClamp.';
const TEXTURE_SENTENCE =
  'device.texture() sets usage, which TextureOptions does not take; TextureOptions takes the keys size, format, dimension, sampleCount, storage and mipLevelCount.';

const WRONG_SAMPLER = { addressMode: 'repeat' } as object;
const WRONG_TEXTURE = { size: [4, 4], format: 'rgba8unorm', usage: 4 } as object;

describe('an option object refuses a key it does not take, with no word dropped (OD-13)', () => {
  it.each([
    ['WebGPU', (r: ReturnType<typeof recordingRhi>) => new SamplerImpl(r.rhi, WRONG_SAMPLER)],
    ['WebGL2', (r: ReturnType<typeof recordingRhi>) => new GlSamplerImpl(r.rhi, WRONG_SAMPLER)],
  ])('a sampler on %s', (_tier, make) => {
    const rec = recordingRhi();
    expect(() => make(rec)).toThrow(new TypeError(SAMPLER_SENTENCE));
  });

  it.each([
    ['WebGPU', (r: ReturnType<typeof recordingRhi>) => new TextureImpl(r.rhi, WRONG_TEXTURE)],
    [
      'WebGL2',
      (r: ReturnType<typeof recordingRhi>) =>
        new GlTextureImpl(new GlDrawing(r.rhi), WRONG_TEXTURE),
    ],
  ])('a texture on %s', (_tier, make) => {
    const rec = recordingRhi();
    expect(() => make(rec)).toThrow(new TypeError(TEXTURE_SENTENCE));
    expect(rec.textures).toEqual([]);
  });

  it('device.sampler() and device.texture() of the WebGL2 device refuse the same keys', async () => {
    const { gl } = fakeGl();
    const device = await createDevice({ device: gl });
    try {
      expect(() => device.sampler(WRONG_SAMPLER)).toThrow(new TypeError(SAMPLER_SENTENCE));
      expect(() => device.texture(WRONG_TEXTURE)).toThrow(new TypeError(TEXTURE_SENTENCE));
      expect(() => device.sampler({ filter: 'nearest', address: 'repeat' })).not.toThrow();
    } finally {
      await device.dispose();
    }
  });
});

describe('each key of the options is taken on each tier', () => {
  const SAMPLER = {
    filter: 'nearest',
    address: 'repeat',
    compare: 'less',
    mipmapFilter: 'linear',
    lodMinClamp: 1,
    lodMaxClamp: 4,
  } as const;
  const TEXTURE = {
    size: [8, 8],
    format: 'rgba8unorm',
    dimension: '2d',
    sampleCount: 1,
    storage: true,
    mipLevelCount: 4,
  } as const;

  it.each([
    ['SamplerImpl', (r: ReturnType<typeof recordingRhi>) => new SamplerImpl(r.rhi, SAMPLER)],
    ['GlSamplerImpl', (r: ReturnType<typeof recordingRhi>) => new GlSamplerImpl(r.rhi, SAMPLER)],
  ])('%s takes every key of SamplerOptions', (_name, make) => {
    expect(() => make(recordingRhi())).not.toThrow();
  });

  it.each([
    ['TextureImpl', (r: ReturnType<typeof recordingRhi>) => new TextureImpl(r.rhi, TEXTURE)],
    [
      'GlTextureImpl',
      (r: ReturnType<typeof recordingRhi>) => new GlTextureImpl(new GlDrawing(r.rhi), TEXTURE),
    ],
  ])('%s takes every key of TextureOptions', (_name, make) => {
    const rec = recordingRhi();
    expect(make(rec).mipLevelCount).toBe(4);
    expect(rec.textureDescs[0]).toMatchObject({ mipLevelCount: 4 });
  });

  it('a misspelled mip key is refused, with the keys the options take', () => {
    const rec = recordingRhi();
    expect(() => new SamplerImpl(rec.rhi, { lodMaxClamps: 1 } as object)).toThrow(
      new TypeError(
        'device.sampler() sets lodMaxClamps, which SamplerOptions does not take; SamplerOptions takes the keys filter, address, compare, mipmapFilter, lodMinClamp and lodMaxClamp.',
      ),
    );
    expect(
      () =>
        new TextureImpl(rec.rhi, { size: [4, 4], format: 'rgba8unorm', mipLevels: 3 } as object),
    ).toThrow(
      new TypeError(
        'device.texture() sets mipLevels, which TextureOptions does not take; TextureOptions takes the keys size, format, dimension, sampleCount, storage and mipLevelCount.',
      ),
    );
  });
});
