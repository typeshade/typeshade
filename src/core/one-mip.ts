export function oneMip<T>(where: string, texture: unknown, passed: T): T {
  const held = texture as { mipLevelCount?: unknown; baseMipLevel?: unknown } | null | undefined;
  const levels = held?.mipLevelCount;
  if (typeof levels !== 'number' || levels < 2) return passed;
  if (typeof held?.baseMipLevel === 'number')
    throw new TypeError(
      `${where} takes a view of one mip level; this TextureView has ${levels} mip levels. Make it with view({ baseMipLevel, mipLevelCount: 1 }) (Rule 11.11).`,
    );
  throw new TypeError(
    `${where} takes one mip level; this Texture has ${levels} mip levels. Pass texture.view({ baseMipLevel, mipLevelCount: 1 }) for the level (Rule 11.11).`,
  );
}
