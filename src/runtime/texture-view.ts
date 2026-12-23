import { describe } from '../core/host-entry.js';
import { oneMip } from '../core/one-mip.js';
import { valueText } from './value-text.js';
import type { Texture, TextureView } from './resources.js';
import { keyRefusal } from '../core/option-keys.js';

const VIEW_KEYS = ['baseMipLevel', 'mipLevelCount'] as const;

const whole = (n: unknown, min: number): n is number =>
  Number.isSafeInteger(n) && (n as number) >= min;

export class TextureViewImpl implements TextureView {
  constructor(
    readonly texture: Texture,
    readonly baseMipLevel: number,
    readonly mipLevelCount: number,
  ) {}
}

export function textureView(
  texture: Texture,
  options: { readonly baseMipLevel?: number; readonly mipLevelCount?: number } | undefined,
): TextureView {
  const levels = texture.mipLevelCount;
  const given = (options ?? {}) as Record<string, unknown>;
  if (typeof given !== 'object' || given === null)
    throw new TypeError(
      `view() takes { baseMipLevel, mipLevelCount } or nothing; got ${describe(options)}.`,
    );
  const key = Object.keys(given).find((k) => !(VIEW_KEYS as readonly string[]).includes(k));
  if (key !== undefined)
    throw new TypeError(keyRefusal('view()', key, 'the view options', VIEW_KEYS));
  const base = given['baseMipLevel'] ?? 0;
  if (!whole(base, 0) || base >= levels)
    throw new TypeError(
      `view(): baseMipLevel ${valueText(base)} is not a whole number from 0 to ${levels - 1}. This texture has ${levels} mip level${levels === 1 ? '' : 's'}.`,
    );
  const count = given['mipLevelCount'] ?? levels - base;
  if (!whole(count, 1) || base + count > levels)
    throw new TypeError(
      `view(): mipLevelCount ${valueText(count)} is not a whole number of 1 or more that fits from baseMipLevel ${base}. This texture has ${levels} mip level${levels === 1 ? '' : 's'}.`,
    );
  return new TextureViewImpl(texture, base, count);
}

export function foreignView(v: unknown, own: (t: unknown) => boolean, where: string): void {
  if (v instanceof TextureViewImpl && !own(v.texture))
    throw new TypeError(`${where} takes a TextureView of a Texture that this device made.`);
}

function checkTarget(
  where: string,
  target: unknown,
  isTexture: (t: unknown) => boolean,
  own: (t: unknown) => boolean,
): void {
  foreignView(target, own, where);
  oneMip(where, target instanceof TextureViewImpl || isTexture(target) ? target : undefined, 0);
}

export function checkViewTargets(
  targets: unknown,
  isTexture: (t: unknown) => boolean,
  own: (t: unknown) => boolean,
): void {
  const t = (typeof targets === 'object' && targets !== null ? targets : {}) as Record<
    string,
    unknown
  >;
  const color = Array.isArray(t['color']) ? (t['color'] as unknown[]) : [];
  color.forEach((c, i) => {
    const target = typeof c === 'object' && c !== null && 'target' in c ? c['target'] : c;
    checkTarget(`pass(): colour target ${i}`, target, isTexture, own);
  });
  const d = t['depth'];
  const depth = typeof d === 'object' && d !== null && 'target' in d ? d['target'] : d;
  checkTarget('pass(): the depth target', depth, isTexture, own);
}

export function levelOf(v: unknown): { baseMipLevel: number; mipLevelCount: number } | undefined {
  return v instanceof TextureViewImpl
    ? { baseMipLevel: v.baseMipLevel, mipLevelCount: v.mipLevelCount }
    : undefined;
}
