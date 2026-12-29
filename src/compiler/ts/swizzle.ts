import { isVectorType, laneType, readSwizzle } from '../../core/ir/lanes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { authorTypeText } from './context.js';

export type SwizzleOk = {
  readonly ok: true;
  readonly type: ShaderType;
  readonly lanes: readonly number[];
};
export type SwizzleErr = { readonly ok: false; readonly message: string };
export type SwizzleResult = SwizzleOk | SwizzleErr;

export function parseSwizzle(base: ShaderType, comps: string): SwizzleResult {
  if (!isVectorType(base)) {
    return {
      ok: false,
      message: `.${comps} on ${authorTypeText(base)} — swizzle requires vec2/vec3/vec4.`,
    };
  }
  const read = readSwizzle(comps, base.n);
  if (!('fault' in read)) return { ok: true, type: laneType(base, read.length), lanes: read };
  const message = {
    count: `.${comps} — a swizzle takes 1–4 components.`,
    mixed: `.${comps} mixes xyzw and rgba sets (WGSL forbids, e.g. ".xg").`,
    letter: `.${comps} — '${read.letter}' is not a component (xyzw / rgba).`,
    range: `.${comps} out of range on ${authorTypeText(base)}.`,
  }[read.fault];
  return { ok: false, message };
}
