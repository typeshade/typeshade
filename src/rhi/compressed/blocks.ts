import type { RhiTextureDesc, RhiTextureWrite } from '../rhi.js';
import { levelSize } from '../texture-region.js';
import { compressedFormatOf, type CompressedFormat } from './formats.js';

export const article = (name: string): string => (/^[aeiou]/.test(name) ? 'an' : 'a');

export const blocksAcross = (texels: number, block: number): number => Math.ceil(texels / block);

export function checkCompressedDesc(format: CompressedFormat, desc: RhiTextureDesc): void {
  const [width, height] = desc.size;
  const { name, blockWidth: bw, blockHeight: bh } = format;
  if (width % bw !== 0 || height % bh !== 0)
    throw new TypeError(
      `createTexture: ${article(name)} ${name} texture takes a size in multiples of ${bw} × ${bh}. Got ${width} × ${height}.`,
    );
  if ((desc.sampleCount ?? 1) > 1)
    throw new TypeError(
      `createTexture: ${article(name)} ${name} texture is sampled only. It takes no sampleCount.`,
    );
  if ((desc.dimension ?? '2d') === '3d')
    throw new TypeError(
      `createTexture: ${article(name)} ${name} texture is sampled only. It takes no dimension.`,
    );
  for (const usage of desc.usage)
    if (usage !== 'sampled' && usage !== 'copy-dst')
      throw new TypeError(
        `createTexture: ${article(name)} ${name} texture is sampled only. It takes no ${usage === 'storage' ? 'storage' : `${usage} usage`}.`,
      );
}

export interface BlockWrite {
  readonly width: number;
  readonly height: number;
  readonly rowsPerImage: number;
}

export function checkBlockWrite(
  format: CompressedFormat,
  texture: { readonly width: number; readonly height: number },
  region: RhiTextureWrite,
  dataBytes: number,
): BlockWrite {
  const { name, blockWidth: bw, blockHeight: bh, blockBytes } = format;
  const { bytesPerRow, width, height, mipLevel = 0, origin = [0, 0] } = region;
  const [x, y] = origin;
  const reachesRight = x + width === levelSize(texture.width, mipLevel);
  const reachesBottom = y + height === levelSize(texture.height, mipLevel);
  if (
    x % bw !== 0 ||
    y % bh !== 0 ||
    (width % bw !== 0 && !reachesRight) ||
    (height % bh !== 0 && !reachesBottom)
  )
    throw new TypeError(
      `writeTexture: ${article(name)} ${name} texture is written in blocks of ${bw} × ${bh}. The region ${x}, ${y}, ${width} × ${height} cuts a block.`,
    );
  const cols = blocksAcross(width, bw);
  const rows = blocksAcross(height, bh);
  const row = cols * blockBytes;
  if (bytesPerRow !== row)
    throw new TypeError(
      `writeTexture: a row of ${cols} blocks of ${blockBytes} bytes takes ${row} bytes. bytesPerRow is ${bytesPerRow}.`,
    );
  const bytes = rows * row;
  if (dataBytes !== bytes)
    throw new TypeError(
      `writeTexture: the region takes ${bytes} bytes: ${rows} rows of ${cols} blocks of ${blockBytes} bytes. Got ${dataBytes}.`,
    );
  return { width: cols * bw, height: rows * bh, rowsPerImage: rows };
}

export function refuseCompressedTarget(name: string): void {
  if (compressedFormatOf(name) !== undefined)
    throw new TypeError(
      `beginRenderPass: ${article(name)} ${name} texture is not a target. It is sampled only.`,
    );
}

export function refuseCompressedRead(name: string): void {
  if (compressedFormatOf(name) !== undefined)
    throw new TypeError(
      `readTexture: ${article(name)} ${name} texture is sampled only. It cannot be read back.`,
    );
}

export function refuseCompressedPassTarget(name: string): void {
  if (compressedFormatOf(name) !== undefined)
    throw new TypeError(
      `pass(): ${article(name)} ${name} texture is not a target. It is sampled only.`,
    );
}
