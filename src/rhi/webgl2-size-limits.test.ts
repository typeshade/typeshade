import { describe, expect, it } from 'bun:test';
import { webgl2Device } from './webgl2.js';
import { fakeGl } from './webgl2-fake-gl.js';

const setup = (most: number) => {
  const fake = fakeGl({ parameters: { MAX_TEXTURE_SIZE: most } });
  return { ...fake, device: webgl2Device(fake.gl) };
};

describe('a resource past MAX_TEXTURE_SIZE on the WebGL2 device (#2718)', () => {
  it('makes a storage buffer that fills the largest data texture, and refuses 4 bytes more', () => {
    const { device } = setup(2048);
    const most = 2048 * 2048 * 4;
    expect(device.createBuffer({ size: most, usage: ['storage'] }).size).toBe(most);
    expect(() => device.createBuffer({ size: most + 4, usage: ['storage'] })).toThrow(
      'A storage buffer holds 4194305 elements of 4 bytes, and a data texture of this WebGL2 context holds at most 4194304 (MAX_TEXTURE_SIZE is 2048). More is not supported yet on the WebGL2 tier (Rule 11.8).',
    );
  });

  it('puts no such limit on a vertex buffer, which is no texture', () => {
    const size = 2048 * 2048 * 4 + 4;
    expect(setup(2048).device.createBuffer({ size, usage: ['vertex'] }).size).toBe(size);
  });

  it('makes a texture with a side of the limit, and refuses the next one before a GL call', () => {
    const { device, of } = setup(4096);
    const make = (w: number, h: number) =>
      device.createTexture({ size: [w, h, 1], format: 'rgba8unorm', usage: ['render'] });
    make(4096, 1);
    make(1, 4096);
    expect(of('texStorage2D')).toHaveLength(2);
    expect(() => make(4097, 1)).toThrow(
      'A rgba8unorm texture is 4097x1, and a texture of this WebGL2 context is at most 4096x4096 (MAX_TEXTURE_SIZE).',
    );
    expect(of('createTexture')).toHaveLength(2);
  });
});
