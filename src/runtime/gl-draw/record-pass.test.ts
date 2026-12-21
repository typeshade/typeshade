import { describe, expect, it } from 'bun:test';
import { fakeGl } from '../../rhi/webgl2-fake-gl.js';
import { webgl2Device } from '../../rhi/webgl2.js';
import { GlDrawing } from './drawing.js';
import { recordPass } from './record-pass.js';
import { GlTextureImpl } from './texture.js';

const standIn = (format: string): GlTextureImpl =>
  Object.defineProperties(Object.create(GlTextureImpl.prototype) as GlTextureImpl, {
    format: { value: format },
    mipLevelCount: { value: 1 },
  });

describe('a pass of the WebGL2 runtime and a compressed texture', () => {
  const drawing = () => new GlDrawing(webgl2Device(fakeGl().gl));

  it('refuses a compressed texture as a colour target', () => {
    expect(() =>
      recordPass(drawing(), { color: [standIn('bc1-rgba-unorm')] }, () => undefined),
    ).toThrow(
      new TypeError('pass(): a bc1-rgba-unorm texture is not a target. It is sampled only.'),
    );
  });

  it('refuses a compressed texture as a depth target', () => {
    expect(() =>
      recordPass(drawing(), { depth: standIn('astc-4x4-unorm') }, () => undefined),
    ).toThrow(
      new TypeError('pass(): an astc-4x4-unorm texture is not a target. It is sampled only.'),
    );
  });

  it('takes an uncompressed colour target', () => {
    const d = drawing();
    const colour = new GlTextureImpl(d, { size: [4, 4], format: 'rgba8unorm' });
    expect(() => recordPass(d, { color: [colour] }, () => undefined)).not.toThrow();
  });
});
