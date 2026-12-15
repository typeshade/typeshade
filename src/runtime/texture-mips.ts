import { valueText } from './value-text.js';
import type { TextureOptions } from './resources.js';

const whole = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 1;

export const mipLevelsOf = (width: number, height: number): number =>
  Math.floor(Math.log2(Math.max(width, height))) + 1;

export function mipLevelCountOf(o: TextureOptions): number {
  const count = o.mipLevelCount;
  if (count === undefined) return 1;
  if (!whole(count))
    throw new TypeError(
      `device.texture() takes mipLevelCount as a whole number of 1 or more; got ${valueText(count)}.`,
    );
  if (count === 1) return 1;
  if ((o.sampleCount ?? 1) !== 1)
    throw new TypeError(
      `device.texture(): a multisampled texture has one mip level; got mipLevelCount ${count}.`,
    );
  if ((o.dimension ?? '2d') !== '2d' || (o.size[2] ?? 1) !== 1)
    throw new TypeError(
      `device.texture(): mipLevelCount ${count} on a layered or 3D texture is not supported yet (Rule 11.11); a 2D texture of one layer takes more than one mip level.`,
    );
  const most = mipLevelsOf(o.size[0], o.size[1]);
  if (count > most)
    throw new TypeError(
      `device.texture(): mipLevelCount ${count} is more than a ${o.size[0]} × ${o.size[1]} texture holds; it holds ${most} mip level${most === 1 ? '' : 's'} at most.`,
    );
  return count;
}

export function checkResize(width: number, height: number, levels: number): void {
  if (levels === 1) return;
  const most = mipLevelsOf(width, height);
  if (levels > most)
    throw new TypeError(
      `resize(): a ${width} × ${height} texture holds ${most} mip level${most === 1 ? '' : 's'} at most, and this texture has ${levels}; make a new texture with a smaller mipLevelCount.`,
    );
}
