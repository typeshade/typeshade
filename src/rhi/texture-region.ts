export type TextureOp = 'writeTexture' | 'readTexture';

export const levelSize = (size: number, level: number): number => Math.max(1, size >> level);

export function checkMipLevel(count: number, level: number, who: TextureOp): void {
  if (!Number.isInteger(level) || level < 0 || level >= count)
    throw new TypeError(
      `${who}: mip level ${String(level)} is not one of the ${String(count)} levels of this texture.`,
    );
}

export function checkLayer(count: number, layer: number, who: TextureOp): void {
  if (!Number.isInteger(layer) || layer < 0 || layer >= count)
    throw new TypeError(
      `${who}: layer ${String(layer)} is not one of the ${String(count)} layers of this texture.`,
    );
}

export function checkRegion(
  base: { readonly width: number; readonly height: number },
  level: number,
  [x, y]: readonly [number, number],
  w: number,
  h: number,
  who: TextureOp,
): void {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0)
    throw new TypeError(
      `${who}: the origin ${String(x)}, ${String(y)} is not a pair of whole numbers of 0 or more.`,
    );
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1)
    throw new TypeError(
      `${who}: a ${String(w)}x${String(h)} region has no texels: each side is a whole number of 1 or more.`,
    );
  const lw = levelSize(base.width, level);
  const lh = levelSize(base.height, level);
  if (x + w > lw || y + h > lh)
    throw new TypeError(
      `${who}: the region ${String(x)}, ${String(y)}, ${String(w)}x${String(h)} is outside level ${String(level)}, which is ${String(lw)}x${String(lh)}.`,
    );
}

export function checkRows(
  texelBytes: number,
  bytesPerRow: number,
  width: number,
  height: number,
  dataBytes: number,
  who: TextureOp,
): void {
  const row = width * texelBytes;
  if (!(bytesPerRow >= row))
    throw new TypeError(
      `${who}: a row of ${String(width)} texels takes at least ${String(row)} bytes; bytesPerRow is ${String(bytesPerRow)}.`,
    );
  const total = bytesPerRow * (height - 1) + row;
  if (!(dataBytes >= total))
    throw new TypeError(
      `${who}: a ${String(width)}x${String(height)} region of ${String(texelBytes)}-byte texels takes at least ${String(total)} bytes in rows of ${String(bytesPerRow)} bytes; got ${String(dataBytes)} bytes.`,
    );
}
