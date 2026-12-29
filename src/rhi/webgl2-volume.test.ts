// Verifies: Rule 11.11.
import { describe, expect, it } from 'bun:test';
import { webgl2Device } from './webgl2.js';
import { colourPass, fakeGl, pipelineOf } from './webgl2-fake-gl.js';
import type { RhiTextureDesc } from './rhi.js';

const setup = (most = 2048) => {
  const fake = fakeGl({ parameters: { MAX_3D_TEXTURE_SIZE: most } });
  return { ...fake, device: webgl2Device(fake.gl) };
};

const volume = (
  w: number,
  h: number,
  d: number,
  more: Partial<RhiTextureDesc> = {},
): RhiTextureDesc => ({
  size: [w, h, d],
  dimension: '3d',
  format: 'rgba8unorm',
  usage: ['sampled'],
  ...more,
});

describe('a 3D texture of the WebGL2 RHI (change 0226)', () => {
  it('is immutable storage of the three sides on TEXTURE_3D', () => {
    const { device, of } = setup();
    expect(device.createTexture(volume(5, 3, 4)).dimension).toBe('3d');
    expect(of('texStorage3D', 'texStorage2D')).toEqual(['texStorage3D(TEXTURE_3D,1,RGBA8,5,3,4)']);
  });

  it.each([
    ['width', [257, 1, 1]],
    ['height', [1, 257, 1]],
    ['depth', [1, 1, 257]],
  ] as const)('is at most MAX_3D_TEXTURE_SIZE in %s', (_side, [w, h, d]) => {
    expect(() => setup(257).device.createTexture(volume(w, h, d))).not.toThrow();
    const { device, of } = setup(256);
    expect(() => device.createTexture(volume(w, h, d))).toThrow(
      `A rgba8unorm texture is ${String(w)}x${String(h)}x${String(d)}, and a 3D texture of this WebGL2 context is at most 256x256x256 (MAX_3D_TEXTURE_SIZE).`,
    );
    expect(of('createTexture')).toEqual([]);
  });

  it('has a texel on each side', () => {
    expect(() => setup().device.createTexture(volume(2, 2, 0))).toThrow(
      'A 2x2x0 texture has no texels: each side is a whole number of 1 or more.',
    );
  });

  it('holds no depth format and one mip level', () => {
    const { device } = setup();
    expect(() => device.createTexture(volume(2, 2, 2, { format: 'depth32float' }))).toThrow(
      'texture(): a depth32float texture is 2D: no 3D texture holds a depth format. Give a colour format, or make the texture 2d.',
    );
    expect(() => device.createTexture(volume(4, 4, 4, { mipLevelCount: 2 }))).toThrow(
      'A 3D or layered texture with more than one mip level is not supported yet.',
    );
  });

  it('binds a native texture of a 3D slot as TEXTURE_3D', async () => {
    const { device, gl, of } = setup();
    const layout = [
      {
        binding: 0,
        visibility: 2,
        name: 'solid',
        texture: { sampleType: 'float', viewDimension: '3d', multisampled: false },
      },
    ];
    const pipeline = await pipelineOf(device, { layouts: [layout] });
    const group = device.createBindGroup(device.createBindGroupLayout(layout), [
      { binding: 0, resource: { native: gl.createTexture()! } },
    ]);
    colourPass(device, {}, (p) => {
      p.setPipeline(pipeline);
      p.setBindGroup(0, group);
      p.draw(3);
    });
    const bound = of('bindTexture').filter((c) => c.startsWith('bindTexture(TEXTURE_3D,'));
    expect(bound).toHaveLength(2);
    expect(bound[0]).toBe('bindTexture(TEXTURE_3D,null)');
    expect(bound[1]).not.toBe('bindTexture(TEXTURE_3D,null)');
  });

  it('takes no writeTexture', () => {
    const { device } = setup();
    const t = device.createTexture(volume(2, 2, 2));
    expect(() =>
      device.writeTexture(t, new Uint8Array(16), { bytesPerRow: 8, width: 2, height: 2 }),
    ).toThrow('writeTexture: a 3D texture is not supported yet on the WebGL2 tier.');
  });

  it('is read at its first slice, and no other', async () => {
    const { device, of } = setup();
    const t = device.createTexture(volume(2, 2, 3));
    await device.readTexture(t, 4);
    expect(of('framebufferTextureLayer')).toEqual([
      expect.stringMatching(/,COLOR_ATTACHMENT0,texture\d+,0,0\)$/),
    ]);
    await expect(device.readTexture(t, 4, { layer: 1 })).rejects.toThrow();
  });
});
