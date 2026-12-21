// Verifies: Rule 11.11.

import { describe, expect, it } from 'bun:test';
import { downsample, mipTaps, unormMean } from './mip-filter.js';
import { mipPlanOf } from './mip-format.js';

describe('the taps of one axis', () => {
  it('reads one texel of a level of one', () => {
    expect(mipTaps(1, 0)).toEqual([0, 1]);
  });

  it('reads two texels of an even level, with no overlap', () => {
    expect([0, 1, 2].map((i) => mipTaps(6, i))).toEqual([
      [0, 2],
      [2, 2],
      [4, 2],
    ]);
  });

  it('reads three texels of an odd level, and the neighbours share one', () => {
    expect([0, 1].map((i) => mipTaps(5, i))).toEqual([
      [0, 3],
      [2, 3],
    ]);
  });
});

describe('the integer rule floor((2s + d) / (2d))', () => {
  it('is s for one tap', () => {
    for (const s of [0, 1, 254, 255]) expect(unormMean(s, 1)).toBe(s);
  });

  it('is s / d rounded half up', () => {
    expect(unormMean(1, 2)).toBe(1);
    expect(unormMean(513, 6)).toBe(86);
    expect(unormMean(255, 3)).toBe(85);
    expect(unormMean(2, 4)).toBe(1);
  });

  it('is (s + 2) >> 2 for four taps', () => {
    for (let s = 0; s <= 4 * 255; s++) expect(unormMean(s, 4)).toBe((s + 2) >> 2);
  });
});

describe('the worked cases of change 0177', () => {
  it('reads all nine texels of 3 x 3 into 1 x 1', () => {
    const level = downsample([0, 1, 2, 3, 4, 5, 6, 7, 8], 3, 3, 1, 'unorm');
    expect([level.width, level.height, [...level.texels]]).toEqual([1, 1, [4]]);
  });

  it('reads 5 x 3 into 2 x 1 with column 2 in both', () => {
    const columns = [0, 1, 2, 3, 4];
    const level = downsample([...columns, ...columns, ...columns], 5, 3, 1, 'unorm');
    expect([level.width, level.height, [...level.texels]]).toEqual([2, 1, [1, 3]]);
  });

  it('gives 85 for the r8unorm texels 0, 0, 255 of 3 x 1', () => {
    const level = downsample([0, 0, 255], 3, 1, 1, 'unorm');
    expect([level.width, level.height, [...level.texels]]).toEqual([1, 1, [85]]);
  });

  it('reads the last row and column of an odd level, which a 2 x 2 clamp drops', () => {
    const level = downsample([0, 0, 255, 0, 0, 255, 0, 0, 255], 3, 3, 1, 'unorm');
    expect([...level.texels]).toEqual([85]);
  });
});

describe('an even level', () => {
  it('is the 2 x 2 box of the integer rule', () => {
    const src = Array.from({ length: 16 }, (_, i) => (i * 37 + 11) % 256);
    const level = downsample(src, 4, 4, 1, 'unorm');
    const box = (x: number, y: number): number =>
      (src[y * 4 + x]! + src[y * 4 + x + 1]! + src[y * 4 + x + 4]! + src[y * 4 + x + 5]! + 2) >> 2;
    const want = [box(0, 0), box(2, 0), box(0, 2), box(2, 2)];
    expect([level.width, level.height]).toEqual([2, 2]);
    expect([...level.texels]).toEqual([want[0], want[1], want[2], want[3]]);
  });

  it('keeps each channel apart', () => {
    const level = downsample([10, 200, 20, 100, 30, 0, 40, 255], 2, 2, 2, 'unorm');
    expect([...level.texels]).toEqual([25, 139]);
  });
});

describe('the float rule', () => {
  it('sums each row from the left, then the rows from the top, in f32', () => {
    const big = 16777216;
    const level = downsample([big, 1, 1, 1], 2, 2, 1, 'float');
    expect([...level.texels]).toEqual([Math.fround(16777218 / 4)]);
  });

  it('divides an odd level by the number of taps', () => {
    const level = downsample([0.5, 0.25, 1], 3, 1, 1, 'float');
    expect([...level.texels]).toEqual([Math.fround(1.75 / 3)]);
  });
});

describe('the formats', () => {
  it('has the integer rule for the five formats of Decision 5', () => {
    for (const f of ['r8unorm', 'rg8unorm', 'rgba8unorm', 'bgra8unorm', 'rgb10a2unorm'])
      expect(mipPlanOf(f)).toMatchObject({ rule: 'unorm' });
  });

  it('gives rgb10a2unorm its maxima', () => {
    expect(mipPlanOf('rgb10a2unorm')).toMatchObject({ max: [1023, 1023, 1023, 3] });
  });

  it('has the float rule for sRGB and the float formats', () => {
    for (const f of ['rgba8unorm-srgb', 'r16float', 'rg11b10ufloat', 'rgba32float'])
      expect(mipPlanOf(f)).toMatchObject({ rule: 'float' });
  });

  it.each([
    [
      'rgba8snorm',
      'generateMipmaps(): a rgba8snorm texture is not supported (Rule 11.11): an snorm format is not colour-renderable on every tier, and the blit that fills each level draws into it.',
    ],
    [
      'r32uint',
      'generateMipmaps(): a r32uint texture is not supported (Rule 11.11): an integer format has no filter, and the mean of integers has no single meaning on every tier.',
    ],
    [
      'depth24plus',
      'generateMipmaps(): a depth24plus texture is not supported (Rule 11.11): a depth or stencil format has no colour mean, and the blit draws colour.',
    ],
    [
      'bc1-rgba-unorm',
      'generateMipmaps(): a bc1-rgba-unorm texture is not supported (Rule 11.11): a compressed format cannot be drawn into.',
    ],
  ])('refuses %s', (format, text) => {
    expect(mipPlanOf(format)).toBe(text);
  });
});
