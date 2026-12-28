import { describe, expect, it } from 'bun:test';
import { SHADE_DTS } from './ambient.js';
import { INTRINSICS, PORTABLE_INTRINSICS, PRE_EMIT_INTRINSICS } from '../core/intrinsics.js';
import {
  BREADTH_BUILTINS,
  EXTRA_BUILTIN_FUNCTIONS,
  MATH_CONST_ALIAS,
  MATH_EXPAND_ALIAS,
  MATH_FN_ALIAS,
} from '../compiler/ts/math-alias.js';
import { MAT_CTOR, VEC_CTOR } from '../compiler/ts/lower/constructors.js';
import { compile } from '../compiler/ts/compile.js';

const errorsOf = (src: string): string[] =>
  compile(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => d.message);

function mathObjectMembers(dts: string): string[] {
  const start = dts.indexOf('interface MathObject {');
  if (start < 0) return [];
  const end = dts.indexOf('\n}', start);
  const body = dts.slice(start, end < 0 ? undefined : end);
  return [...body.matchAll(/^\s{2}(\w+)\s*[(<]/gm)].map((m) => m[1] ?? '');
}

const DECLARED: readonly string[] = [
  ...new Set([
    ...[...SHADE_DTS.matchAll(/declare function (\w+)[(<]/g)].map((m) => m[1] ?? ''),
    ...mathObjectMembers(SHADE_DTS),
  ]),
].sort();

const CATALOGUE: readonly string[] = [
  ...Object.keys(INTRINSICS),
  ...PORTABLE_INTRINSICS,
  ...PRE_EMIT_INTRINSICS,
].sort();

function surfaceNameOf(id: string): string {
  const spelling = (INTRINSICS as Readonly<Record<string, { wgsl(a: readonly string[]): string }>>)[
    id
  ];
  if (spelling === undefined) return id;
  let text: string;
  try {
    text = spelling.wgsl(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  } catch {
    return id;
  }
  return /^([A-Za-z_]\w*)\s*\(/.exec(text)?.[1] ?? id;
}

const EXPRESSION_FORMS: Readonly<Record<string, string>> = {
  structuredClone: 'structuredClone(0.5)',
  vec2: 'vec2(0., 0.)',
  vec3: 'vec3(0., 0., 0.)',
  vec4: 'vec4(0., 0., 0., 1.)',
  vec2f: 'vec2f(0., 0.)',
  vec3f: 'vec3f(0., 0., 0.)',
  vec4f: 'vec4f(0., 0., 0., 1.)',
  vec2i: 'vec2i(0, 0)',
  vec3i: 'vec3i(0, 0, 0)',
  vec4i: 'vec4i(0, 0, 0, 1)',
  vec2u: 'vec2u(0, 0)',
  vec3u: 'vec3u(0, 0, 0)',
  vec4u: 'vec4u(0, 0, 0, 1)',
  vec2b: 'vec2b(true, false)',
  vec3b: 'vec3b(true, false, true)',
  vec4b: 'vec4b(true, false, true, false)',
  vec2f64: 'vec2f64(f64(0.), f64(0.))',
  vec3f64: 'vec3f64(f64(0.), f64(0.), f64(0.))',
  vec4f64: 'vec4f64(f64(0.), f64(0.), f64(0.), f64(0.))',
  mat2x2f: 'mat2x2f()',
  mat2x3f: 'mat2x3f()',
  mat2x4f: 'mat2x4f()',
  mat3x2f: 'mat3x2f()',
  mat3x3f: 'mat3x3f()',
  mat3x4f: 'mat3x4f()',
  mat4x2f: 'mat4x2f()',
  mat4x3f: 'mat4x3f()',
  mat4x4f: 'mat4x4f()',
  array: 'array<f32, 2>(0., 1.)',
  fill: 'fill<f32, 2>(0.)',
  random: 'random(0.5)',
  zip: 'zip(array<f32, 2>(0., 1.), array<f32, 2>(2., 3.), (a, b) => a * b)',
};

const DECLARATION_FORMS: readonly string[] = [
  'builtin',
  'location',
  'vertex',
  'fragment',
  'compute',
  'uniform',
  'storage',
  'interpolate',
  'invariant',
  'blend_src',
  'workgroup_size',
  'pure',
];

const DECLARATION_WITNESS = `"use typeshade";
@pure declare function hostGain(x: f32): f32;
interface U {
  k: f32;
}
declare const un: uniform<U>;
declare const out: storage<array<f32>, "read_write">;
interface V {
  pos: builtin<"position", { invariant: true }>;
  uv: location<0, vec2>;
  id: location<1, u32, { interpolate: "flat" }>;
}
interface Dual {
  a: location<0, vec4, { blend_src: 0 }>;
  b: location<0, vec4, { blend_src: 1 }>;
}
@vertex export function vs(i: builtin<"vertex_index">): V {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.), id: i };
}
@fragment export function fs(v: V): Dual {
  const c = vec4(un.k, 0., 0., 1.);
  return { a: c, b: c };
}
function bump(v: f32): f32 {
  return v + un.k;
}
function put(): f32 {
  return un.k;
}
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = put();
  out[gid.x] = bump(out[gid.x]);
}
@workgroup_size([128]) export function scale(xs: array<f32>): void {
  for (let i = 0; i < xs.length; i++) { xs[i] = xs[i] * un.k; }
}
`;

const LOWERABLE: ReadonlySet<string> = new Set([
  ...CATALOGUE,
  ...CATALOGUE.map(surfaceNameOf),
  ...Object.keys(MATH_FN_ALIAS),
  ...Object.keys(MATH_EXPAND_ALIAS),
  ...Object.keys(MATH_CONST_ALIAS),
  ...BREADTH_BUILTINS,
  ...EXTRA_BUILTIN_FUNCTIONS,
  'bool',
  'f64',
  ...Object.keys(VEC_CTOR),
  ...Object.keys(MAT_CTOR),
  ...Object.keys(EXPRESSION_FORMS),
  ...DECLARATION_FORMS,
]);

const DECLARED_NOT_LOWERABLE: Readonly<Record<string, string>> = {};

const EDSL_ONLY = (what: string, issue: string): string =>
  `${what}; reachable from the EDSL only, with no front-end route (${issue})`;
const INTERNAL = (what: string): string => `${what}; an internal id a writer emits, never authored`;

const VEC_BITCAST =
  'the vector form of `bitcast<T>(e)` (change 0044, #478): one declared name over the six width ids, which this list cannot map';
const AUTHORABLE_NOT_DECLARED: Readonly<Record<string, string>> = {
  bitcastU32: EDSL_ONLY('audit G11: `bitcast<T>(e)` has no authoring spelling', '#150'),
  bitcastF32: EDSL_ONLY('audit G11: `bitcast<T>(e)` has no authoring spelling', '#150'),
  bitcastVec2U32: VEC_BITCAST,
  bitcastVec3U32: VEC_BITCAST,
  bitcastVec4U32: VEC_BITCAST,
  bitcastVec2F32: VEC_BITCAST,
  bitcastVec3F32: VEC_BITCAST,
  bitcastVec4F32: VEC_BITCAST,
  f64FromParts: EDSL_ONLY('audit F64-13: the f64 lane bridge has no author spelling', '#151'),
  f64Parts: EDSL_ONLY('audit F64-13: the f64 lane bridge has no author spelling', '#151'),
  f64Cbrt: INTERNAL('the id `Math.cbrt` of an f64 lowers to'),
  f64Expm1: INTERNAL('the id `Math.expm1` of an f64 lowers to'),
  f64Log10: INTERNAL('the id `Math.log10` of an f64 lowers to'),
  f64Log1p: INTERNAL('the id `Math.log1p` of an f64 lowers to'),
  '~': 'an operator is spelled by syntax, not by a name, so the ambient library has nothing to declare for it (#160 added it, §52)',
  arrayLength: INTERNAL(
    'the builtin `xs.length` lowers to on a runtime-sized storage array; its free spelling was removed (change 0112)',
  ),
  storageFetchF32: INTERNAL('the GLSL storage-emulation fetch helper'),
  storageFetchI32: INTERNAL('the GLSL storage-emulation fetch helper'),
  storageFetchU32: INTERNAL('the GLSL storage-emulation fetch helper'),
};

describe('the ambient library and the lowerer are the same surface (S2)', () => {
  it('reads both sides, and both HALVES of the declared side, so no arm below is vacuous', () => {
    expect(DECLARED.length).toBeGreaterThan(100);
    expect(CATALOGUE.length).toBeGreaterThan(100);
    expect(DECLARED).toContain('textureSample');
    expect(CATALOGUE).toContain('textureSampleCubeArray');
    expect(mathObjectMembers(SHADE_DTS).length).toBeGreaterThan(20);
    expect(mathObjectMembers(SHADE_DTS)).toContain('acosh');
  });

  it('lowers every authoring form this file claims is one, witness by witness', () => {
    const refused: string[] = [];
    for (const [name, expr] of Object.entries(EXPRESSION_FORMS)) {
      const errors = errorsOf(`"use typeshade"
export function f(): f32 {
  const a = ${expr}
  return 0.
}
`);
      if (errors.length > 0) refused.push(`${name}: ${errors[0] ?? ''}`);
    }
    expect(refused).toEqual([]);
    expect(errorsOf(DECLARATION_WITNESS)).toEqual([]);
  });

  it('refuses a name that is in no registry, so TS8004 is the signal this suite reads', () => {
    expect(
      errorsOf(`"use typeshade";
export function f(): f32 {
  const a = notAnIntrinsicAnywhere(0.5);
  return 0.;
}
`),
    ).not.toEqual([]);
  });

  it('declares nothing the lowerer cannot take: declared ⊆ lowerable', () => {
    const orphans = DECLARED.filter(
      (name) => !LOWERABLE.has(name) && !(name in DECLARED_NOT_LOWERABLE),
    );
    expect(orphans).toEqual([]);
  });

  it('takes nothing the editor would underline: authorable ⊆ declared', () => {
    const undeclared = CATALOGUE.filter(
      (id) => !DECLARED.includes(surfaceNameOf(id)) && !(id in AUTHORABLE_NOT_DECLARED),
    );
    expect(undeclared).toEqual([]);
  });

  it('loses the AUTHORABLE_NOT_DECLARED entry of an id the ambient library has since declared', () => {
    const declared = Object.keys(AUTHORABLE_NOT_DECLARED).filter((id) =>
      DECLARED.includes(surfaceNameOf(id)),
    );
    expect(declared).toEqual([]);
  });

  it('names, for every allowlisted id, the surface that owns it instead', () => {
    const vague = Object.entries(AUTHORABLE_NOT_DECLARED).filter(
      ([, reason]) => !/#\d+|internal id/.test(reason),
    );
    expect(vague.map(([id]) => id)).toEqual([]);
  });

  it('keeps every allowlisted id a row of the catalogue, so a removed id loses its entry', () => {
    expect(Object.keys(AUTHORABLE_NOT_DECLARED).filter((id) => !CATALOGUE.includes(id))).toEqual(
      [],
    );
    expect(Object.keys(DECLARED_NOT_LOWERABLE).filter((n) => !DECLARED.includes(n))).toEqual([]);
  });
});
