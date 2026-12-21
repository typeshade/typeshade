import { describe, expect, it } from 'bun:test';
import { webgl2Device } from './webgl2.js';
import type { GlTexture } from './webgl2/handles.js';
import { fakeGl } from './webgl2-fake-gl.js';

function setup(format = 'rgba8unorm', size: [number, number] = [8, 4], levels = 3) {
  const fake = fakeGl();
  const device = webgl2Device(fake.gl);
  const texture = device.createTexture({
    size: [size[0], size[1], 1],
    format,
    usage: [],
    mipLevelCount: levels,
  });
  return { ...fake, device, texture };
}

const uploads = (calls: string[]) => calls.filter((c) => c.startsWith('texSubImage2D('));

describe('WebGL2 writeTexture with an origin', () => {
  it('has one layer', () => {
    expect((setup().texture as GlTexture).layers).toBe(1);
  });

  it('passes the origin and the level to texSubImage2D', () => {
    const { device, texture, calls } = setup();
    device.writeTexture(texture, new Uint8Array(2 * 1 * 4), {
      bytesPerRow: 8,
      width: 2,
      height: 1,
      origin: [3, 2],
    });
    expect(uploads(calls)[0]).toContain('texSubImage2D(TEXTURE_2D,0,3,2,2,1,RGBA,UNSIGNED_BYTE');
    device.writeTexture(texture, new Uint8Array(4), {
      bytesPerRow: 4,
      width: 1,
      height: 1,
      mipLevel: 1,
      origin: [3, 1],
    });
    expect(uploads(calls)[1]).toContain('texSubImage2D(TEXTURE_2D,1,3,1,1,1,RGBA,UNSIGNED_BYTE');
  });

  it('keeps the origin at 0, 0 by default', () => {
    const { device, texture, calls } = setup();
    device.writeTexture(texture, new Uint8Array(4), { bytesPerRow: 4, width: 1, height: 1 });
    expect(uploads(calls)[0]).toContain('texSubImage2D(TEXTURE_2D,0,0,0,1,1,');
  });

  it('keeps the red-blue swap with an origin', () => {
    const { device, texture, calls } = setup('bgra8unorm', [4, 4], 1);
    device.writeTexture(texture, new Uint8Array([1, 2, 3, 4, 0, 0, 0, 0]), {
      bytesPerRow: 16,
      width: 1,
      height: 1,
      origin: [2, 1],
    });
    expect(uploads(calls)[0]).toContain('texSubImage2D(TEXTURE_2D,0,2,1,1,1,');
    expect(uploads(calls)[0]).toContain('[3,2,1,4,');
  });

  const write = (region: object) => {
    const { device, texture, calls } = setup();
    return {
      calls,
      run: () =>
        device.writeTexture(texture, new Uint8Array(64), {
          bytesPerRow: 4,
          width: 1,
          height: 1,
          ...region,
        }),
    };
  };

  it.each([
    [
      { width: 2, height: 2, bytesPerRow: 8, origin: [7, 3] },
      'the region 7, 3, 2x2 is outside level 0, which is 8x4.',
    ],
    [{ origin: [8, 0] }, 'the region 8, 0, 1x1 is outside level 0, which is 8x4.'],
    [{ mipLevel: 2, origin: [0, 1] }, 'the region 0, 1, 1x1 is outside level 2, which is 2x1.'],
    [{ origin: [-1, 0] }, 'the origin -1, 0 is not a pair of whole numbers of 0 or more.'],
    [{ origin: [0, 1.5] }, 'the origin 0, 1.5 is not a pair of whole numbers of 0 or more.'],
    [{ width: 0 }, 'a 0x1 region has no texels: each side is a whole number of 1 or more.'],
    [{ height: 0 }, 'a 1x0 region has no texels: each side is a whole number of 1 or more.'],
    [{ layer: 1 }, 'layer 1 is not one of the 1 layers of this texture.'],
    [{ layer: -1 }, 'layer -1 is not one of the 1 layers of this texture.'],
    [{ layer: 0.5 }, 'layer 0.5 is not one of the 1 layers of this texture.'],
    [{ mipLevel: 3 }, 'mip level 3 is not one of the 3 levels of this texture.'],
  ])('refuses %j', (region, text) => {
    const { run, calls } = write(region);
    expect(run).toThrow(new TypeError(`writeTexture: ${text}`));
    expect(uploads(calls)).toEqual([]);
  });
});

describe('WebGL2 readTexture with a target', () => {
  it('refuses a layer past the one layer, and a level past the count', async () => {
    const { device, texture } = setup();
    await expect(device.readTexture(texture, 4, { layer: 1 })).rejects.toThrow(
      new TypeError('readTexture: layer 1 is not one of the 1 layers of this texture.'),
    );
    await expect(device.readTexture(texture, 4, { mipLevel: 3 })).rejects.toThrow(
      new TypeError('readTexture: mip level 3 is not one of the 3 levels of this texture.'),
    );
  });

  it('reads the level that is named', async () => {
    const { device, texture } = setup();
    await expect(device.readTexture(texture, 4, { mipLevel: 1, layer: 0 })).resolves.toHaveLength(
      4 * 2 * 4,
    );
  });
});

describe('WebGL2 writeTexture rows', () => {
  it('takes the row length from the format for a padded row', () => {
    const { device, texture, calls } = setup('rgba8unorm', [8, 4], 1);
    device.writeTexture(texture, new Uint8Array(256 + 12), {
      bytesPerRow: 256,
      width: 3,
      height: 2,
    });
    expect(calls).toContain('pixelStorei(UNPACK_ROW_LENGTH,64)');
    expect(calls.at(-2)).toBe('pixelStorei(UNPACK_ROW_LENGTH,0)');
  });

  it('refuses a row that is not a multiple of the texel, a short row and short data', () => {
    const { device, texture, calls } = setup('rgba8unorm', [8, 4], 1);
    const write = (bytes: number, bytesPerRow: number) => () =>
      device.writeTexture(texture, new Uint8Array(bytes), { bytesPerRow, width: 3, height: 2 });
    expect(write(64, 13)).toThrow(
      'writeTexture: bytesPerRow 13 is not a multiple of the 4-byte texel.',
    );
    expect(write(64, 8)).toThrow('writeTexture: a row of 3 texels takes at least 12 bytes');
    expect(write(20, 16)).toThrow(
      'writeTexture: a 3x2 region of 4-byte texels takes at least 28 bytes',
    );
    expect(uploads(calls)).toEqual([]);
  });
});
