export const levelSize = (size: number, level: number): number =>
  Math.max(1, Math.floor(size / 2 ** level));

export const maxMipLevelCount = (width: number, height: number): number =>
  Math.max(1, Math.floor(Math.log2(Math.max(width, height))) + 1);

export function levelOffsets(
  width: number,
  height: number,
  layers: number,
  texelBytes: number,
  count: number,
): number[] {
  const offsets: number[] = [];
  let at = 0;
  for (let level = 0; level < count; level++) {
    offsets.push(at);
    at += levelSize(width, level) * levelSize(height, level) * layers * texelBytes;
  }
  offsets.push(at);
  return offsets;
}
