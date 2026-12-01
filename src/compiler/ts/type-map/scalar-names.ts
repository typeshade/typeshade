// Implements: Rule 4.8 (docs/language-design.md; traced in reqs/).

import type { ShaderType } from '../../../core/ir/types.js';
import {
  boolT,
  f32T,
  f64T,
  i32T,
  matT,
  u32T,
  vec2bT,
  vec2f64T,
  vec2fT,
  vec2iT,
  vec2uT,
  vec3bT,
  vec3f64T,
  vec3fT,
  vec3uT,
  vec4bT,
  vec4f64T,
  vec4fT,
  vec4iT,
  vec4uT,
} from '../../../core/ir/types.js';
import { logicalTypeKey as typeKey } from '../optional.js';

const vec3iT = { kind: 'vec', n: 3, elem: 'i32' } as const satisfies ShaderType;

// Why: wgsl.txt:4621 and glsl-es-300.txt:955-967 give a matrix of 2, 3 or 4 columns and rows on
// both targets.
const MAT_TYPE_NAMES: Readonly<Record<string, ShaderType>> = Object.fromEntries([
  ...([2, 3, 4] as const).flatMap((cols) =>
    ([2, 3, 4] as const).flatMap((rows) => {
      const t = matT(cols, rows);
      return cols === rows
        ? [[`mat${cols}x${rows}`, t] as const, [`mat${cols}`, t] as const]
        : [[`mat${cols}x${rows}`, t] as const];
    }),
  ),
  ...([2, 3, 4] as const).flatMap((cols) =>
    ([2, 3, 4] as const).map((rows) => [`mat${cols}x${rows}f`, matT(cols, rows)] as const),
  ),
]);

export const SCALAR_AND_VEC_MAP: Readonly<Record<string, ShaderType>> = {
  f32: f32T,
  f64: f64T,
  i32: i32T,
  u32: u32T,
  bool: boolT,
  vec2: vec2fT,
  vec3: vec3fT,
  vec4: vec4fT,
  vec2f: vec2fT,
  vec3f: vec3fT,
  vec4f: vec4fT,
  vec2u: vec2uT,
  vec3u: vec3uT,
  vec4u: vec4uT,
  vec2i: vec2iT,
  vec3i: vec3iT,
  vec4i: vec4iT,
  vec2b: vec2bT,
  vec3b: vec3bT,
  vec4b: vec4bT,
  ...MAT_TYPE_NAMES,
  vec2f64: vec2f64T,
  vec3f64: vec3f64T,
  vec4f64: vec4f64T,
  vec2d: vec2f64T,
  vec3d: vec3f64T,
  vec4d: vec4f64T,
};

const AUTHOR_NAME_BY_KEY: ReadonlyMap<string, string> = (() => {
  const out = new Map<string, string>();
  for (const [name, t] of Object.entries(SCALAR_AND_VEC_MAP)) {
    const key = typeKey(t);
    if (!out.has(key)) out.set(key, name);
  }
  return out;
})();

export function authorTypeName(t: ShaderType): string | undefined {
  return AUTHOR_NAME_BY_KEY.get(typeKey(t));
}
