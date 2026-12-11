// Verifies: Rule 11.11.

import { describe, expect, it } from 'vitest';
import { recordingRhi } from '../rhi/recording-rhi.js';
import { fakeGl } from '../rhi/webgl2-fake-gl.js';
import { GlDrawing } from './gl-draw/drawing.js';
import { GlSamplerImpl } from './gl-draw/sampler.js';
import { GlTextureImpl } from './gl-draw/texture.js';
import { SamplerImpl, TextureImpl } from './resources.js';
import { createDevice } from './device.js';
import type { Runtime } from './runtime.js';

declare const rt: Runtime;

const typeProbes = (): void => {
  // @ts-expect-error addressMode is WebGPU's name; the option is address
  rt.sampler({ addressMode: 'repeat' });
  rt.sampler({ address: 'repeat' });
  rt.sampler();
  rt.texture({ size: [4, 4], format: 'rgba8unorm', storage: true });
  rt.sampler({ label: 'host' } as object);
  rt.texture({ label: 'host' } as object);
};
void typeProbes;

const SAMPLER_SENTENCE =
  'device.sampler() sets addressMode, which SamplerOptions does not take; SamplerOptions takes the keys filter, address and compare.';
const TEXTURE_SENTENCE =
  'device.texture() sets usage, which TextureOptions does not take; TextureOptions takes the keys size, format, dimension, sampleCount and storage.';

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
