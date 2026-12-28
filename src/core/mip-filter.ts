import { levelSize } from './texture-target.js';

export type MipRule = 'unorm' | 'float';

export const mipTaps = (n: number, i: number): readonly [start: number, count: number] =>
  n === 1 ? [0, 1] : [2 * i, n % 2 === 0 ? 2 : 3];

export const unormMean = (sum: number, d: number): number => Math.floor((2 * sum + d) / (2 * d));

export interface MipLevelTexels {
  readonly width: number;
  readonly height: number;
  readonly texels: Uint16Array | Float32Array;
}

export function downsample(
  src: ArrayLike<number>,
  width: number,
  height: number,
  channels: number,
  rule: MipRule,
): MipLevelTexels {
  const dw = levelSize(width, 1);
  const dh = levelSize(height, 1);
  const out =
    rule === 'unorm' ? new Uint16Array(dw * dh * channels) : new Float32Array(dw * dh * channels);
  for (let y = 0; y < dh; y++) {
    const [y0, ny] = mipTaps(height, y);
    for (let x = 0; x < dw; x++) {
      const [x0, nx] = mipTaps(width, x);
      for (let c = 0; c < channels; c++) {
        let total = 0;
        for (let v = 0; v < ny; v++) {
          let row = 0;
          for (let u = 0; u < nx; u++) {
            const texel = src[((y0 + v) * width + x0 + u) * channels + c]!;
            row = rule === 'unorm' ? row + texel : Math.fround(row + texel);
          }
          total = rule === 'unorm' ? total + row : Math.fround(total + row);
        }
        out[(y * dw + x) * channels + c] =
          rule === 'unorm' ? unormMean(total, nx * ny) : Math.fround(total / (nx * ny));
      }
    }
  }
  return { width: dw, height: dh, texels: out };
}
