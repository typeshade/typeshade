export function oneMip<T>(where: string, texture: unknown, passed: T): T {
  const levels = (texture as { mipLevelCount?: unknown } | null)?.mipLevelCount;
  if (typeof levels === 'number' && levels > 1)
    throw new TypeError(
      `${where} takes a texture of one mip level; a Texture of ${levels} mip levels is not supported yet as a pass target or a storage binding (Rule 11.11). Change 0177 makes view({ baseMipLevel, mipLevelCount: 1 }) one.`,
    );
  return passed;
}
