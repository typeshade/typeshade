import type { ModuleDecl } from './ir/index.js';
import { unspellable, WGSL_PREDECLARED } from './reserved-words.js';
import {
  GLSL_ES300_BUILTIN_FUNCTIONS,
  GLSL_ES300_RESERVED,
  GLSL_WRITER_RESERVED,
} from './reserved-words.js';

export type HostTarget = 'wgsl' | 'glsl';

export interface HostSymbolName {
  readonly name: string;
  readonly spelling?: { readonly wgsl?: string; readonly glsl?: string } | undefined;
}

// Why: no identifier of the IR, TypeScript, WGSL or GLSL holds '#', so a placeholder meets no name.
const MARK = '#';

export const isPlaceholder = (name: string): boolean => name.startsWith(MARK);

export const placeholder = (authored: string, spelled?: string): string =>
  spelled === undefined ? `${MARK}${authored}` : `${MARK}${authored}${MARK}${spelled}`;

export const authoredOf = (name: string): string =>
  isPlaceholder(name) ? name.split(MARK)[1]! : name;

export const hostNameOf = (name: string): string => name.slice(name.lastIndexOf(MARK) + 1);

const targetTakes = (target: HostTarget, name: string): boolean =>
  unspellable(target, name) ||
  (target === 'wgsl'
    ? WGSL_PREDECLARED.has(name)
    : GLSL_ES300_BUILTIN_FUNCTIONS.has(name) ||
      GLSL_ES300_RESERVED.has(name) ||
      GLSL_WRITER_RESERVED.has(name));

export const isIdentifierShaped = (name: string): boolean => /^[\p{L}\p{M}\p{N}_$]+$/u.test(name);

export function hostSpelling(x: HostSymbolName, target: HostTarget): string {
  const own = x.spelling?.[target];
  if (own !== undefined) return own;
  const name = authoredOf(x.name);
  return isIdentifierShaped(name) && targetTakes(target, name) ? `${name}_` : name;
}

export const hostSpellingsOf = (m: ModuleDecl, target: HostTarget): ReadonlySet<string> =>
  new Set((m.externs ?? []).map((x) => hostSpelling(x, target)));
