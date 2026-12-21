import { describe, expect, it } from 'bun:test';
import { checkLayer, checkMipLevel, checkRegion, checkRows, levelSize } from './texture-region.js';

const base = { width: 8, height: 4 };

describe('the shared texture region checks', () => {
  it('sizes a mip level down to 1', () => {
    expect([0, 1, 2, 3, 4].map((l) => levelSize(8, l))).toEqual([8, 4, 2, 1, 1]);
  });

  it('accepts a valid level, layer and region', () => {
    expect(() => checkMipLevel(3, 2, 'writeTexture')).not.toThrow();
    expect(() => checkLayer(2, 1, 'readTexture')).not.toThrow();
    expect(() => checkRegion(base, 1, [2, 1], 2, 1, 'writeTexture')).not.toThrow();
  });

  it.each([
    [3, 'writeTexture', 'writeTexture: mip level 3 is not one of the 3 levels of this texture.'],
    [-1, 'readTexture', 'readTexture: mip level -1 is not one of the 3 levels of this texture.'],
    [0.5, 'readTexture', 'readTexture: mip level 0.5 is not one of the 3 levels of this texture.'],
  ] as const)('refuses mip level %s', (level, who, text) => {
    expect(() => checkMipLevel(3, level, who)).toThrow(new TypeError(text));
  });

  it.each([
    [2, 'writeTexture', 'writeTexture: layer 2 is not one of the 2 layers of this texture.'],
    [-1, 'readTexture', 'readTexture: layer -1 is not one of the 2 layers of this texture.'],
    [1.5, 'readTexture', 'readTexture: layer 1.5 is not one of the 2 layers of this texture.'],
  ] as const)('refuses layer %s', (layer, who, text) => {
    expect(() => checkLayer(2, layer, who)).toThrow(new TypeError(text));
  });

  it.each([
    [[-1, 0], 1, 1, 'writeTexture: the origin -1, 0 is not a pair of whole numbers of 0 or more.'],
    [
      [0, 1.5],
      1,
      1,
      'writeTexture: the origin 0, 1.5 is not a pair of whole numbers of 0 or more.',
    ],
    [
      [0, 0],
      0,
      2,
      'writeTexture: a 0x2 region has no texels: each side is a whole number of 1 or more.',
    ],
    [
      [0, 0],
      2,
      Number.NaN,
      'writeTexture: a 2xNaN region has no texels: each side is a whole number of 1 or more.',
    ],
    [[3, 0], 2, 1, 'writeTexture: the region 3, 0, 2x1 is outside level 1, which is 4x2.'],
  ] as const)('refuses the region at %j', (origin, w, h, text) => {
    expect(() => checkRegion(base, 1, origin, w, h, 'writeTexture')).toThrow(new TypeError(text));
  });
});

describe('a fractional region size', () => {
  it('is refused like a size of 0', () => {
    expect(() => checkRegion({ width: 4, height: 4 }, 0, [0, 0], 1.5, 2, 'writeTexture')).toThrow(
      'writeTexture: a 1.5x2 region has no texels: each side is a whole number of 1 or more.',
    );
  });
});

describe('the shared row checks of a texture write', () => {
  it('accepts a tight and a padded layout', () => {
    expect(() => checkRows(4, 8, 2, 2, 16, 'writeTexture')).not.toThrow();
    expect(() => checkRows(4, 256, 3, 2, 256 + 12, 'writeTexture')).not.toThrow();
  });

  it('refuses a row that is shorter than the texels', () => {
    expect(() => checkRows(4, 7, 2, 2, 64, 'writeTexture')).toThrow(
      new TypeError('writeTexture: a row of 2 texels takes at least 8 bytes; bytesPerRow is 7.'),
    );
  });

  it('refuses data that is shorter than the region', () => {
    expect(() => checkRows(4, 256, 3, 2, 267, 'writeTexture')).toThrow(
      new TypeError(
        'writeTexture: a 3x2 region of 4-byte texels takes at least 268 bytes in rows of 256 bytes; got 267 bytes.',
      ),
    );
  });
});
