// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 2.1, Rule 7.10

import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
  analyzeSourceFile,
  createTypeshadeLanguageService,
  createTypeshadeLanguageServiceWith,
} from './service.js';
import { SHADE_DTS } from './ambient.js';
import { checkDocuments } from './check.js';
import { compile } from '../compiler/ts/compile.js';
import { compileTsSource } from '../compiler/ts/source-file.js';
import { MATH_CONST_ALIAS, MATH_MEMBER_NAMES } from '../compiler/ts/math-alias.js';
import { LIBRARY_TYPE_NAMES, isLibraryTypeName } from '../compiler/ts/type-map.js';
import { LIBRARY_VALUES, isLibraryValueName } from '../compiler/ts/semantic.js';
import { builtinValueNames } from '../compiler/ts/lower/expression.js';

const editorRefusal = (source: string): string | null => {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.ts', source);
  const d = service.getDiagnostics('a.ts');
  return d.length === 0 ? null : `${d[0]!.source} ${String(d[0]!.code)}: ${String(d[0]!.message)}`;
};

const compilerRefusal = (source: string): string | null => {
  const d = compileTsSource(source).diagnostics.filter((x) => x.category === 'error');
  return d.length === 0 ? null : `${d[0]!.code}: ${d[0]!.message}`;
};

const FS = (decl: string, body: string): string => `"use typeshade"
${decl}
@fragment export function fs(uv: location<0, vec2>): vec4 {
${body}
}
`;

const OPT = (body: string): string =>
  FS(`function run(v: f32 | undefined): f32 { ${body} }`, '  return vec4(run(uv.x), 0., 0., 1.)');

const ROWS: readonly (readonly [string, string, 'accept' | 'refuse'])[] = [
  [
    'array zero value',
    FS(
      '',
      '  let s: array<u32, 32> = array<u32, 32>();\n  s[0] = 1;\n  return vec4(f32(s[0]), 0., 0., 1.)',
    ),
    'accept',
  ],
  [
    'array with a wrong count',
    FS('', '  const s = array<u32, 32>(1, 2);\n  return vec4(f32(s[0]), 0., 0., 1.)'),
    'refuse',
  ],
  [
    'bitcast to vec4u',
    FS('', '  const w = bitcast<vec4u>(vec4(uv, 0., 1.))\n  return bitcast<vec4>(w)'),
    'accept',
  ],
  [
    'bitcast to vec2u and vec3u',
    FS(
      '',
      '  const a = bitcast<vec2u>(uv)\n  const b = bitcast<vec3u>(vec3(uv, 1.))\n  return vec4(f32(a.x), f32(b.z), 0., 1.)',
    ),
    'accept',
  ],
  [
    'bitcast to vec3u of a vec4',
    FS('', '  const b = bitcast<vec3u>(vec4(uv, 0., 1.))\n  return vec4(f32(b.x), 0., 0., 1.)'),
    'refuse',
  ],
  [
    'select of bools',
    FS(
      '',
      '  const a = uv.x > 0.\n  const s = select(a, a, a)\n  return vec4(s ? 1. : 0., 0., 0., 1.)',
    ),
    'accept',
  ],
  [
    'select of bool vectors',
    FS(
      '',
      '  const a = uv.x > 0.\n  const s = select(vec2b(false, false), vec2b(true, true), a)\n  return vec4(s.x ? 1. : 0., 0., 0., 1.)',
    ),
    'accept',
  ],
  [
    'select with a vector condition',
    FS(
      '',
      '  const c = vec2b(true, false)\n  const s = select(vec2(0., 0.), uv, c)\n  return vec4(s, 0., 1.)',
    ),
    'accept',
  ],
  ['vec3(x, v2)', FS('', '  const w = vec3(uv.x, uv)\n  return vec4(w, 1.)'), 'accept'],
  ['vec3(v2, x)', FS('', '  const w = vec3(uv, uv.x)\n  return vec4(w, 1.)'), 'accept'],
  ['vec4(x, v2, w)', FS('', '  const w = vec4(uv.x, uv, uv.y)\n  return w'), 'accept'],
  ['vec4(x, y, v2)', FS('', '  const w = vec4(uv.x, uv.y, uv)\n  return w'), 'accept'],
  ['vec4(v2, x, y)', FS('', '  const w = vec4(uv, uv.x, uv.y)\n  return w'), 'accept'],
  ['vec4(v3, x)', FS('', '  const w = vec4(vec3(uv, 1.), uv.x)\n  return w'), 'accept'],
  [
    'vec3u(x, v2u)',
    FS('', '  const w = vec3u(u32(1), vec2u(2, 3))\n  return vec4(f32(w.x) * 0., 0., 0., 1.)'),
    'accept',
  ],
  ['f32(bool)', FS('', '  const k = f32(true)\n  return vec4(k, 0., 0., 1.)'), 'accept'],
  ['i32(bool)', FS('', '  const k = i32(true)\n  return vec4(f32(k) * 0., 0., 0., 1.)'), 'accept'],
  ['u32(bool)', FS('', '  const k = u32(true)\n  return vec4(f32(k) * 0., 0., 0., 1.)'), 'accept'],
  [
    'bool(number)',
    FS('', '  const k = bool(1.)\n  return vec4(k ? 1. : 0., 0., 0., 1.)'),
    'accept',
  ],
  [
    'normalize of a scalar',
    FS('', '  const n = normalize(uv.x)\n  return vec4(n, 0., 0., 1.)'),
    'refuse',
  ],
  [
    'reflect of a scalar',
    FS('', '  const r = reflect(uv.x, uv.x)\n  return vec4(r, 0., 0., 1.)'),
    'refuse',
  ],
  [
    'faceForward of a scalar',
    FS('', '  const r = faceForward(uv.x, uv.x, uv.x)\n  return vec4(r, 0., 0., 1.)'),
    'refuse',
  ],
  [
    'refract of a scalar',
    FS('', '  const r = refract(uv.x, uv.x, 0.5)\n  return vec4(r, 0., 0., 1.)'),
    'refuse',
  ],
  [
    'sign of an unsigned vector',
    FS('', '  const g = sign(vec2u(1, 2))\n  return vec4(f32(g.x) * 0., 0., 0., 1.)'),
    'refuse',
  ],
  [
    'ldexp with a float exponent',
    FS('', '  const k = ldexp(uv.x, 2.5)\n  return vec4(k, 0., 0., 1.)'),
    'refuse',
  ],
  [
    'ldexp with an i32 exponent',
    FS('', '  const k = ldexp(uv.x, i32(2))\n  return vec4(k, 0., 0., 1.)'),
    'accept',
  ],
  [
    'the removed arrayLength call, on a fixed array',
    FS(
      '',
      '  const a = array(1., 2., 3.)\n  const n = arrayLength(a)\n  return vec4(f32(n) * 0., 0., 0., 1.)',
    ),
    'refuse',
  ],
  [
    'binding declared with an interface',
    FS('interface P { m: mat4 }\ndeclare const U: uniform<P>', '  return U.m * vec4(uv, 0., 1.)'),
    'accept',
  ],
  [
    'binding declared with a type literal',
    FS('declare const U: uniform<{ m: mat4 }>', '  return U.m * vec4(uv, 0., 1.)'),
    'refuse',
  ],
  [
    'gather on a non-array integer texture, whole vector',
    FS(
      'declare const t: texture_2d<u32>\ndeclare const smp: sampler\nfunction take(v: vec4u): u32 { return v.x }',
      '  const n = take(textureGather(0, t, smp, uv))\n  return vec4(f32(n) * 0., 0., 0., 1.)',
    ),
    'accept',
  ],
  [
    'gather on an ARRAY integer texture, whole vector',
    FS(
      'declare const t: texture_2d_array<u32>\ndeclare const smp: sampler\nfunction take(v: vec4u): u32 { return v.x }',
      '  const n = take(textureGather(0, t, smp, uv, 0))\n  return vec4(f32(n) * 0., 0., 0., 1.)',
    ),
    'accept',
  ],
  [
    'gather on a cube-ARRAY integer texture, whole vector',
    FS(
      'declare const t: texture_cube_array<u32>\ndeclare const smp: sampler\nfunction take(v: vec4u): u32 { return v.x }',
      '  const n = take(textureGather(0, t, smp, vec3(uv, 1.), 0))\n  return vec4(f32(n) * 0., 0., 0., 1.)',
    ),
    'accept',
  ],
  [
    'gather on a cube u32 texture, whole vector',
    FS(
      'declare const t: texture_cube<u32>\ndeclare const smp: sampler\nfunction take(v: vec4u): u32 { return v.x }',
      '  const n = take(textureGather(0, t, smp, vec3(uv, 1.)))\n  return vec4(f32(n) * 0., 0., 0., 1.)',
    ),
    'accept',
  ],
  [
    'gather on a non-array i32 texture, whole vector',
    FS(
      'declare const t: texture_2d<i32>\ndeclare const smp: sampler\nfunction take(v: vec4i): i32 { return v.x }',
      '  const n = take(textureGather(0, t, smp, uv))\n  return vec4(f32(n) * 0., 0., 0., 1.)',
    ),
    'accept',
  ],
  [
    'gather on an ARRAY i32 texture, whole vector',
    FS(
      'declare const t: texture_2d_array<i32>\ndeclare const smp: sampler\nfunction take(v: vec4i): i32 { return v.x }',
      '  const n = take(textureGather(0, t, smp, uv, 0))\n  return vec4(f32(n) * 0., 0., 0., 1.)',
    ),
    'accept',
  ],
  [
    'gather on a cube i32 texture, whole vector',
    FS(
      'declare const t: texture_cube<i32>\ndeclare const smp: sampler\nfunction take(v: vec4i): i32 { return v.x }',
      '  const n = take(textureGather(0, t, smp, vec3(uv, 1.)))\n  return vec4(f32(n) * 0., 0., 0., 1.)',
    ),
    'accept',
  ],
  [
    'gather on a cube-ARRAY i32 texture, whole vector',
    FS(
      'declare const t: texture_cube_array<i32>\ndeclare const smp: sampler\nfunction take(v: vec4i): i32 { return v.x }',
      '  const n = take(textureGather(0, t, smp, vec3(uv, 1.), 0))\n  return vec4(f32(n) * 0., 0., 0., 1.)',
    ),
    'accept',
  ],
  [
    'fill of a u32 array with 0',
    FS('', '  const s = fill<u32, 4>(0);\n  return vec4(f32(s[0]), 0., 0., 1.)'),
    'accept',
  ],
  [
    'fill of a u32 array with 1.5',
    FS('', '  const s = fill<u32, 4>(1.5);\n  return vec4(f32(s[0]), 0., 0., 1.)'),
    'refuse',
  ],
  [
    'fill of a vec2 array with a vec2',
    FS('', '  const w = fill<vec2, 2>(vec2(1., 2.));\n  return vec4(w[1], 0., 1.)'),
    'accept',
  ],
  [
    'fill of a vec2 array with a vec3',
    FS('', '  const w = fill<vec2, 2>(vec3(1., 2., 3.));\n  return vec4(w[1], 0., 1.)'),
    'refuse',
  ],
  [
    'optional: === undefined in an if',
    OPT('if (v === undefined) { return -1.; } return v * 2.;'),
    'accept',
  ],
  [
    'optional: undefined === v, reversed',
    OPT('if (undefined === v) { return -1.; } return v;'),
    'accept',
  ],
  ['optional: !== undefined in a ternary', OPT('return v !== undefined ? v : -1.;'), 'accept'],
  [
    'optional: == undefined and != undefined',
    OPT('if (undefined == v) { return -1.; } if (v != undefined) { return v; } return -2.;'),
    'accept',
  ],
  [
    'optional: !(v === undefined)',
    OPT('if (!(v === undefined)) { return v; } return -1.;'),
    'accept',
  ],
  ['optional: the right of &&', OPT('return v !== undefined && v > 1. ? v : -1.;'), 'accept'],
  ['optional: the right of ||', OPT('return v === undefined || v > 1. ? -1. : v;'), 'accept'],
  [
    'optional: a while condition',
    OPT('let s = 0.; while (v !== undefined && s < v) { s = s + 1.; } return s;'),
    'accept',
  ],
  [
    'optional: an early break',
    OPT(
      'let s = 0.; for (let i = 0; i < 4; i++) { if (v === undefined) { break; } s = s + v; } return s;',
    ),
    'accept',
  ],
  [
    'optional: an early continue',
    OPT(
      'let s = 0.; for (let i = 0; i < 4; i++) { if (v === undefined) { continue; } s = s + v; } return s;',
    ),
    'accept',
  ],
  [
    'optional: an assignment narrows',
    OPT('let w: f32 | undefined; w = 1.; return w + 1.;'),
    'accept',
  ],
  [
    'optional: an initializer narrows',
    OPT('let w: f32 | undefined = 1.; return w * 2.;'),
    'accept',
  ],
  ['optional: ??=', OPT('v ??= 3.; return v + 1.;'), 'accept'],
  ['optional: ?? gives the value', OPT('return v ?? -1.;'), 'accept'],
  [
    'optional: a const a closure captures keeps its narrowing',
    OPT(
      'if (v !== undefined) { const w = v; const g = (k: f32): f32 => w * k; return g(2.); } return 0.;',
    ),
    'accept',
  ],
  [
    'optional: a let assigned after the closure loses it',
    OPT(
      'let w = v; if (w !== undefined) { const g = (k: f32): f32 => w * k; w = undefined; return g(2.); } return 0.;',
    ),
    'refuse',
  ],
  [
    'optional: a member path narrowed by a test',
    FS(
      'class Hit { t: f32; k: f32 | undefined; }\nfunction run(h: Hit): f32 { if (h.k !== undefined) { return h.k * 2.; } return h.t; }',
      '  return vec4(uv, run({ t: 1., k: undefined }), 1.)',
    ),
    'accept',
  ],
  [
    'optional: a member path cleared by an assignment to the root',
    FS(
      'class Hit { t: f32; k: f32 | undefined; }\nfunction run(x: f32): f32 { let h: Hit = { t: x, k: undefined }; h.k = x; h = { t: x, k: undefined }; return h.k; }',
      '  return vec4(uv, run(uv.x), 1.)',
    ),
    'refuse',
  ],
  [
    'optional: an element access is not narrowed, in both halves (a recorded divergence the compiler reports)',
    FS(
      'function run(xs: array<f32 | undefined, 2>): f32 { return (xs[0] ?? 0.) + (xs[1] ?? 0.); }',
      '  return vec4(uv, run([uv.x, undefined]), 1.)',
    ),
    'accept',
  ],
  [
    'optional: an optional parameter omitted at the call',
    FS(
      'function clampTo(x: f32, limit?: f32): f32 { if (limit === undefined) { return x; } return min(x, limit); }',
      '  return vec4(uv, clampTo(uv.x) + clampTo(uv.y, 0.5), 1.)',
    ),
    'accept',
  ],
  [
    'optional: x?: T = d',
    FS('function f(x: f32, k?: f32 = 1.): f32 { return x; }', '  return vec4(uv, f(uv.x), 1.)'),
    'refuse',
  ],
  [
    'optional: a required parameter after an optional one',
    FS('function f(k?: f32, x: f32): f32 { return x; }', '  return vec4(uv, f(1., uv.x), 1.)'),
    'refuse',
  ],
  ['optional: an un-narrowed read under an operator', OPT('return v * 2.;'), 'refuse'],
  ['optional: an un-narrowed read as an argument', OPT('return sqrt(v);'), 'refuse'],
  ['optional: an un-narrowed read as a result', OPT('return v;'), 'refuse'],
  [
    'optional: an un-narrowed read through .x',
    FS(
      'function run(v: vec2 | undefined): f32 { return v.x; }',
      '  return vec4(run(uv), 0., 0., 1.)',
    ),
    'refuse',
  ],
  [
    'optional: an un-narrowed read through an index',
    FS(
      'function run(v: array<f32, 2> | undefined): f32 { return v[0]; }',
      '  return vec4(run(undefined), 0., 0., 1.)',
    ),
    'refuse',
  ],
  ['optional: as a condition', OPT('if (v) { return 1.; } return 0.;'), 'refuse'],
  ['optional: v!', OPT('return v!;'), 'refuse'],
  [
    'optional: o?.m()',
    FS(
      'class P { x: f32; len(): f32 { return this.x; } }\nfunction point(k: f32): P | undefined { if (k < 0.) { return undefined; } return { x: k }; }\nfunction run(k: f32): f32 { const p = point(k); return p?.len() ?? -1.; }',
      '  return vec4(run(uv.x), 0., 0., 1.)',
    ),
    'refuse',
  ],
  [
    'optional: typeof v === "undefined"',
    OPT('if (typeof v === "undefined") { return 0.; } return v;'),
    'refuse',
  ],
  [
    'optional: an aliased condition',
    OPT('const ok = v !== undefined; if (ok) { return v; } return 0.;'),
    'refuse',
  ],
  [
    'optional: a struct field',
    FS(
      'class Q { f: f32 | undefined; }\nfunction run(): f32 { const q = new Q(); return q.f ?? 1.; }',
      '  return vec4(uv, run(), 1.)',
    ),
    'accept',
  ],
  [
    'optional: an array element',
    FS(
      'function run(xs: array<f32 | undefined, 4>): f32 { return xs[1] ?? 1.; }',
      '  return vec4(uv, 0., 1.)',
    ),
    'accept',
  ],
  [
    'optional: a struct with an optional field in a binding',
    FS(
      'class Q { f: f32 | undefined; }\ndeclare const q: uniform<Q>;',
      '  return vec4(uv, 0., 1.)',
    ),
    'refuse',
  ],
  [
    'optional: a binding',
    FS('declare const u: uniform<f32 | undefined>;', '  return vec4(uv, 0., 1.)'),
    'refuse',
  ],
  [
    'optional: a module constant',
    FS('const K: f32 | undefined = 1.;', '  return vec4(uv, 0., 1.)'),
    'refuse',
  ],
  [
    'optional: a module variable',
    FS('let g: f32 | undefined = 1.;', '  return vec4(uv, 0., 1.)'),
    'refuse',
  ],
  [
    "optional: an entry point's parameter",
    `"use typeshade"\n@fragment\nexport function fs(uv: location<0, vec2>, w: location<1, f32 | undefined>): vec4 {\n  return vec4(uv, 0., 1.)\n}\n`,
    'refuse',
  ],
  [
    'optional: f32 | null',
    FS('function f(x: f32 | null): f32 { return 0.; }', '  return vec4(uv, 0., 1.)'),
    'accept',
  ], // Change 0136: every `for` TypeScript accepts compiles but one proved never to end, and an
  [
    'for (;;) with a break',
    FS(
      '',
      '  let a = 0.;\n  for (;;) { a += 1.; if (a > 3.) { break; } }\n  return vec4(a, uv, 1.)',
    ),
    'accept',
  ],
  [
    'for with an f32 counter',
    FS(
      '',
      '  let a = 0.;\n  for (let x = 0.; x < 1.; x += 0.25) { a += x; }\n  return vec4(a, uv, 1.)',
    ),
    'accept',
  ],
  [
    'for with two declarations and a comma update',
    FS(
      '',
      '  let a = 0.;\n  for (let i = 0, j = 10; i < j; i++, j--) { a += f32(j); }\n  return vec4(a, uv, 1.)',
    ),
    'accept',
  ],
  [
    'for (;;) with no way out',
    FS('', '  let a = 0.;\n  for (;;) { a += 1.; }\n  return vec4(a, uv, 1.)'),
    'refuse',
  ],
  [
    "an entry's inferred struct result",
    `"use typeshade"\ninterface Color { color: location<0, vec4> }\n@fragment export function fs(uv: location<0, vec2>) {\n  return { color: vec4(uv, 0., 1.) };\n}\n`,
    'accept',
  ],
  [
    "an entry's literal two structs match",
    `"use typeshade"\ninterface P { a: location<0, vec4> }\ninterface Q { a: location<0, vec4> }\n@fragment export function fs(uv: location<0, vec2>) {\n  return { a: vec4(uv, 0., 1.) };\n}\n`,
    'refuse',
  ],
  [
    'builtin<"vertex_index"> with no type',
    `"use typeshade"\n@vertex export function vs(vi: builtin<"vertex_index">): vec4 {\n  const i: u32 = vi\n  return vec4(f32(i), 0., 0., 1.)\n}\n`,
    'accept',
  ],
  [
    'builtin<"position", { invariant: true }>, an option second',
    `"use typeshade"\ninterface VsOut { pos: builtin<"position", { invariant: true }> }\n@vertex export function vs(): VsOut {\n  const p: vec4 = vec4(0., 0., 0., 1.)\n  return { pos: p }\n}\n`,
    'accept',
  ],
  [
    'builtin<"clip_distances"> with no type, written in the body',
    `"use typeshade"\ninterface VsOut { pos: builtin<"position">; cd: builtin<"clip_distances"> }\n@vertex export function vs(): VsOut {\n  let out: VsOut = { pos: vec4(0.), cd: [0., 0.] }\n  out.cd[0] = 1.\n  return out\n}\n`,
    'refuse',
  ],
  [
    'a VsOut with uv: vec2 and a Color with color: vec4',
    `"use typeshade"\ninterface VsOut { pos: builtin<"position">; uv: vec2 }\ninterface Color { color: vec4 }\n@vertex export function vs(i: builtin<"vertex_index">): VsOut {\n  return { pos: vec4(f32(i), 0., 0., 1.), uv: vec2(0., 0.) }\n}\n@fragment export function fs(v: VsOut): Color {\n  return { color: vec4(v.uv, 0., 1.) }\n}\n`,
    'accept',
  ],
  [
    'the mixed case: A.n given, B.n taken by its name',
    `"use typeshade"\ninterface A { pos: builtin<"position">; uv: location<0, vec2>; n: vec3 }\ninterface B { pos: builtin<"position">; n: vec3 }\n@vertex export function va(): A {\n  return { pos: vec4(0.), uv: vec2(0.), n: vec3(0.) }\n}\n@fragment export function fb(v: B): vec4 {\n  return vec4(v.n, 1.)\n}\n`,
    'accept',
  ],
  [
    'a fragment input whose name no vertex result has',
    `"use typeshade"\ninterface VsOut { pos: builtin<"position">; uv: vec2 }\ninterface FsIn { n: vec3 }\n@vertex export function vs(): VsOut {\n  return { pos: vec4(0.), uv: vec2(0.) }\n}\n@fragment export function fs(v: FsIn): vec4 {\n  return vec4(v.n, 1.)\n}\n`,
    'refuse',
  ],
  [
    'a bool field of an entry I/O struct with no attribute',
    `"use typeshade"\ninterface VsOut { pos: builtin<"position">; ok: bool }\n@vertex export function vs(): VsOut {\n  return { pos: vec4(0.), ok: true }\n}\n`,
    'refuse',
  ],
  [
    'a bare vertex parameter and a bare fragment parameter of its name',
    `"use typeshade"\ninterface VsOut { pos: builtin<"position">; uv: vec2 }\n@vertex export function vs(p: vec2): VsOut {\n  return { pos: vec4(p, 0., 1.), uv: p }\n}\n@fragment export function fs(uv: vec2): vec4 {\n  return vec4(uv, 0., 1.)\n}\n`,
    'accept',
  ],
  [
    'a bare compute parameter',
    `"use typeshade"\n@compute([64]) export function c(x: u32) {\n  const y = x + 1\n}\n`,
    'refuse',
  ],
];

describe('the ambient library declares what the compiler lowers, no wider and no narrower', () => {
  it('has rows on both sides, so neither verdict can carry the suite alone', () => {
    expect(ROWS.filter((r) => r[2] === 'accept').length).toBeGreaterThanOrEqual(10);
    expect(ROWS.filter((r) => r[2] === 'refuse').length).toBeGreaterThanOrEqual(5);
  });

  for (const [name, source, verdict] of ROWS) {
    it(`${name}: the editor and the compiler both ${verdict}`, () => {
      const editor = editorRefusal(source);
      const compiler = compilerRefusal(source);
      expect(
        {
          editor: editor === null ? 'accept' : 'refuse',
          compiler: compiler === null ? 'accept' : 'refuse',
        },
        `editor: ${editor ?? '(clean)'}\ncompiler: ${compiler ?? '(clean)'}`,
      ).toEqual({ editor: verdict, compiler: verdict });
    });
  }

  for (const [name, source] of [
    ['vec4(x, v3)', FS('', '  const v = vec3(uv, 1.)\n  const w = vec4(uv.x, v)\n  return w')],
    ['vec4(v2, v2)', FS('', '  const w = vec4(uv, uv)\n  return w')],
    [
      'vec4(mix(c * 0.5, d, 0.5), 1.) beside them',
      FS(
        '',
        '  const c = vec3(uv, 1.)\n  const d = vec3(0.5)\n  return vec4(mix(c * 0.5, d, 0.5), 1.)',
      ),
    ],
    ['vec3(v3), the identity', FS('', '  const v = vec3(uv, 1.)\n  return vec4(vec3(v), 1.)')],
    [
      'vec2u(v2u), the identity',
      FS('', '  const v = vec2u(1, 2)\n  return vec4(vec2(vec2u(v)), 0., 1.)'),
    ],
  ] as const) {
    it(`${name} is accepted by the editor and the compiler (#157)`, () => {
      expect(editorRefusal(source)).toBeNull();
      expect(compilerRefusal(source)).toBeNull();
    });
  }
});

describe('every type the library declares is a name the compiler knows is declared', () => {
  const declared = (): string[] => {
    const sf = ts.createSourceFile('shade.d.ts', SHADE_DTS, ts.ScriptTarget.Latest, true);
    const out: string[] = [];
    const walk = (n: ts.Node): void => {
      if (
        (ts.isInterfaceDeclaration(n) ||
          ts.isTypeAliasDeclaration(n) ||
          ts.isClassDeclaration(n) ||
          ts.isEnumDeclaration(n)) &&
        n.name !== undefined
      ) {
        out.push(n.name.text);
      }
      ts.forEachChild(n, walk);
    };
    walk(sf);
    return [...new Set(out)].sort();
  };

  it('each one, and no name the library does not declare', () => {
    const names = declared();
    expect(names.filter((n) => !isLibraryTypeName(n))).toEqual([]);
    expect([...LIBRARY_TYPE_NAMES].filter((n) => !names.includes(n))).toEqual([]);
  });
});

describe('every value the library declares is a name the compiler knows is declared', () => {
  const declared = (): string[] => {
    const sf = ts.createSourceFile('shade.d.ts', SHADE_DTS, ts.ScriptTarget.Latest, true);
    const out: string[] = [];
    for (const st of sf.statements) {
      if (ts.isFunctionDeclaration(st) && st.name !== undefined) out.push(st.name.text);
      if (!ts.isVariableStatement(st)) continue;
      for (const d of st.declarationList.declarations) {
        const brand =
          d.type !== undefined &&
          ts.isTypeOperatorNode(d.type) &&
          d.type.operator === ts.SyntaxKind.UniqueKeyword;
        if (ts.isIdentifier(d.name) && !brand) out.push(d.name.text);
      }
    }
    return [...new Set(out)].sort();
  };

  it('each one, and no name the library does not declare', () => {
    const names = declared();
    expect(names.filter((n) => !isLibraryValueName(n))).toEqual([]);
    expect([...LIBRARY_VALUES, ...builtinValueNames()].filter((n) => !names.includes(n))).toEqual(
      [],
    );
  });
});

function mathObjectMembers(dts: string): { readonly calls: string[]; readonly values: string[] } {
  const sf = ts.createSourceFile('shade.d.ts', dts, ts.ScriptTarget.Latest, true);
  const calls = new Set<string>();
  const values = new Set<string>();
  for (const st of sf.statements) {
    if (!ts.isInterfaceDeclaration(st) || st.name.text !== 'MathObject') continue;
    for (const m of st.members) {
      if (m.name === undefined || !ts.isIdentifier(m.name)) continue;
      (ts.isMethodSignature(m) ? calls : values).add(m.name.text);
    }
  }
  return { calls: [...calls].sort(), values: [...values].sort() };
}

const COMPILER_VALUES: readonly string[] = Object.keys(MATH_CONST_ALIAS).sort();
const COMPILER_CALLS: readonly string[] = MATH_MEMBER_NAMES.filter(
  (n) => !COMPILER_VALUES.includes(n),
).sort();

function mathNameDrift(dts: string): string[] {
  const declared = mathObjectMembers(dts);
  const drift: string[] = [];
  for (const [kind, named, has] of [
    ['call', COMPILER_CALLS, declared.calls],
    ['value', COMPILER_VALUES, declared.values],
  ] as const) {
    for (const n of named) {
      if (!has.includes(n)) {
        drift.push(`Math.${n} is a ${kind} the compiler resolves and the library does not declare`);
      }
    }
    for (const n of has) {
      if (!named.includes(n)) {
        drift.push(`Math.${n} is a ${kind} the library declares and the compiler does not resolve`);
      }
    }
  }
  return drift;
}

const ARITIES = [0, 1, 2, 3, 4] as const;
const PARAMETERS = ['x', 'y', 'z', 'w'] as const;

const callSource = (name: string, arity: number): string =>
  '"use typeshade"\nexport function f(x: f32, y: f32, z: f32, w: f32): f32 {\n' +
  `  return Math.${name}(${PARAMETERS.slice(0, arity).join(', ')})\n}\n`;

const valueSource = (name: string): string =>
  `"use typeshade"\nexport function f(): f32 {\n  return Math.${name}\n}\n`;

const unmerged = createTypeshadeLanguageServiceWith({}, analyzeSourceFile, { merge: false });
let opened = 0;
const typescriptRefusal = (source: string): string | null => {
  const uri = `/math/${opened++}.shade.ts`;
  unmerged.openDocument(uri, source);
  const errors = unmerged
    .getDiagnostics(uri)
    .filter((d) => d.source === 'typescript' && d.severity === 'error');
  unmerged.closeDocument(uri);
  const first = errors[0];
  return first === undefined ? null : `TS${String(first.code)}: ${first.message.split('\n')[0]!}`;
};

const disagreements = (
  name: string,
): { arity: number; typescript: string | null; compiler: string | null }[] =>
  ARITIES.flatMap((arity) => {
    const source = callSource(name, arity);
    const typescript = typescriptRefusal(source);
    const compiler = compilerRefusal(source);
    return (typescript === null) === (compiler === null) ? [] : [{ arity, typescript, compiler }];
  });

const KNOWN_DISAGREEMENT: Readonly<Record<string, string>> = { random: '#181' };

describe("the Math object the ambient library declares is the compiler's table (#186)", () => {
  const declared = mathObjectMembers(SHADE_DTS);

  it('reads both sides, so no arm below is vacuous', () => {
    expect(declared.calls.length).toBeGreaterThan(25);
    expect(declared.calls).toContain('sin');
    expect(declared.values).toContain('PI');
    expect(COMPILER_CALLS).toContain('cbrt');
    expect(COMPILER_VALUES).toContain('SQRT1_2');
  });

  it('declares every name the compiler resolves on Math, as the call or the value it is', () => {
    expect(mathNameDrift(SHADE_DTS)).toEqual([]);
  });

  it('sees a name one side lacks, in either direction, in a doctored copy of the library', () => {
    const withoutCall = SHADE_DTS.replace(/^ {2}sin\(.*\n/m, '');
    expect(withoutCall).not.toBe(SHADE_DTS);
    expect(mathNameDrift(withoutCall)).toEqual([
      'Math.sin is a call the compiler resolves and the library does not declare',
    ]);
    const withoutValue = SHADE_DTS.replace(/^ {2}readonly PI: f32\n/m, '');
    expect(withoutValue).not.toBe(SHADE_DTS);
    expect(mathNameDrift(withoutValue)).toEqual([
      'Math.PI is a value the compiler resolves and the library does not declare',
    ]);
    const withExtra = SHADE_DTS.replace(
      'interface MathObject {\n',
      'interface MathObject {\n  clz32(x: number): number\n',
    );
    expect(withExtra).not.toBe(SHADE_DTS);
    expect(mathNameDrift(withExtra)).toEqual([
      'Math.clz32 is a call the library declares and the compiler does not resolve',
    ]);
  });

  const swept = [...new Set([...COMPILER_CALLS, ...declared.calls])]
    .filter((name) => !(name in KNOWN_DISAGREEMENT))
    .sort();

  it('sweeps every call the two tables name but the recorded exclusion', () => {
    expect(swept.length).toBeGreaterThanOrEqual(COMPILER_CALLS.length - 1);
    expect(swept).toContain('cbrt');
    expect(swept).toContain('atan');
    expect(swept).not.toContain('random');
  });

  for (const name of swept) {
    it(`Math.${name}: at every count of arguments both halves accept it or both refuse it`, () => {
      expect(disagreements(name)).toEqual([]);
    });
  }

  it('Math.random is the one exclusion, and it is still needed (#181)', () => {
    expect(
      disagreements('random').map((d) => d.arity),
      "Math.random's halves agree now, or differ at other counts: delete its KNOWN_DISAGREEMENT entry (#181)",
    ).toEqual([0, 1]);
  });

  for (const name of COMPILER_VALUES) {
    it(`Math.${name}: a value both halves read`, () => {
      const source = valueSource(name);
      expect([typescriptRefusal(source), compilerRefusal(source)]).toEqual([null, null]);
    });
  }

  it.each(Object.entries(MATH_CONST_ALIAS))(
    "Math.%s has the compiler's f32 type and retains literal precision in f64 positions",
    (name, value) => {
      const source = `"use typeshade";
const { ${name}: pattern } = Math;
const member = Math.${name};
const DIRECT: f64 = 2 * Math.${name};
const PATTERN: f64 = pattern;
const MEMBER = f64(member);
const CAST = f64(Math.${name});
const NARROW = f64(f32(Math.${name}));
export function read(): f64 { return Math.${name}; }
`;
      const result = compile(source);
      expect(result.diagnostics).toEqual([]);
      const service = createTypeshadeLanguageService();
      service.openDocument('constant.shade.ts', source);
      expect(service.getDiagnostics('constant.shade.ts')).toEqual([]);
      const offset = source.indexOf(`Math.${name}`);
      expect(
        service.getHover('constant.shade.ts', service.positionAt('constant.shade.ts', offset + 5))
          ?.contents,
      ).toContain(`MathObject.${name}: f32`);
      for (const alias of ['pattern', 'member']) {
        const at = source.lastIndexOf(alias);
        expect(
          service.getHover('constant.shade.ts', service.positionAt('constant.shade.ts', at))
            ?.contents,
        ).toContain(`${alias}: f32`);
      }
      expect(compileTsSource(source).expressions.find((e) => e.start === offset)?.type).toEqual({
        kind: 'scalar',
        scalar: 'f32',
      });
      const constants = new Map(result.module.consts.map((c) => [c.name, c.cpuValue]));
      expect(constants.get('DIRECT')).toBe(2 * value);
      for (const id of ['PATTERN', 'CAST']) expect(constants.get(id)).toBe(value);
      for (const id of ['MEMBER', 'NARROW']) expect(constants.get(id)).toBe(Math.fround(value));
      expect(result.eval('read')).toBe(value);
    },
  );
});

describe('a Math member the compiler expands, and atan(y, x), is written one way in both halves (#186)', () => {
  const programOf = (expression: string): string =>
    `"use typeshade"\nexport function f(x: f32, y: f32, z: f32): f32 {\n  return ${expression}\n}\n`;
  const errorsOf = (source: string): string[] =>
    compile(source)
      .diagnostics.filter((d) => d.category === 'error')
      .map((d) => `${d.code} ${d.message}`);

  const EXPRESSIONS: readonly (readonly [string, string, string, string])[] = [
    ['Math.log10(x)', 'log10', 'log10(x: number): number', 'base-10 logarithm'],
    ['Math.log1p(x)', 'log1p', 'log1p(x: number): number', 'natural logarithm of (1 plus'],
    ['Math.expm1(x)', 'expm1', 'expm1(x: number): number', 'minus 1'],
    ['Math.cbrt(x)', 'cbrt', 'cbrt(x: number): number', 'cube root'],
    [
      'Math.hypot(x, y)',
      'hypot',
      'hypot(a: number, b: number, c?: number): number',
      'Euclidean length',
    ],
    [
      'Math.hypot(x, y, z)',
      'hypot',
      'hypot(a: number, b: number, c?: number): number',
      'Euclidean length',
    ],
    [
      'Math.hypot(3, 4)',
      'hypot',
      'hypot(a: number, b: number, c?: number): number',
      'Euclidean length',
    ],
    [
      'Math.atan(y, x)',
      'atan',
      'atan(y: number, x: number): number (+1 overload)',
      'using the signs of both arguments',
    ],
    ['Math.atan(x)', 'atan', 'atan(x: number): number (+1 overload)', 'arctangent of `x`'],
  ];

  for (const [expression, member, signature, phrase] of EXPRESSIONS) {
    it(`${expression}: compiled, nothing in the editor, and ${member} hovers as ${signature}`, () => {
      const source = programOf(expression);
      expect(errorsOf(source)).toEqual([]);
      expect(compile(source).wgsl).toBeDefined();
      const editor = createTypeshadeLanguageService();
      const uri = '/math/expanded.shade.ts';
      editor.openDocument(uri, source);
      expect(editor.getDiagnostics(uri)).toEqual([]);
      expect(typescriptRefusal(source)).toBeNull();
      expect(
        checkDocuments([{ path: 'expanded.shade.ts', uri, text: source }]).diagnostics.filter(
          (d) => d.severity === 'error',
        ),
      ).toEqual([]);
      const at = editor.positionAt(uri, source.indexOf(`Math.${member}`) + 'Math.'.length + 1);
      const hover = editor.getHover(uri, at)?.contents ?? '';
      expect(hover.split('\n')[1]).toBe(`(method) MathObject.${signature}`);
      expect(hover).toContain(phrase);
    });
  }

  const WRONG_COUNT: readonly (readonly [string, string])[] = [
    ['Math.log10()', 'TS8003 log10 expects 1 argument.'],
    ['Math.log1p(x, y)', 'TS8003 log1p expects 1 argument.'],
    ['Math.expm1(x, y)', 'TS8003 expm1 expects 1 argument.'],
    ['Math.cbrt(x, y)', 'TS8003 cbrt expects 1 argument.'],
    ['Math.hypot(x)', 'TS8003 hypot expects 2 or 3 arguments.'],
    ['Math.hypot(x, y, z, x)', 'TS8003 hypot expects 2 or 3 arguments.'],
    ['Math.atan()', 'TS8019 Math.atan expects 1 argument, or 2 for atan(y, x), got 0.'],
    ['Math.atan(x, y, z)', 'TS8019 Math.atan expects 1 argument, or 2 for atan(y, x), got 3.'],
  ];

  for (const [expression, sentence] of WRONG_COUNT) {
    it(`${expression}: one sentence, ${sentence}`, () => {
      const source = programOf(expression);
      expect(errorsOf(source)).toEqual([sentence]);
      const editor = createTypeshadeLanguageService();
      const uri = '/math/refused.shade.ts';
      editor.openDocument(uri, source);
      expect(
        editor.getDiagnostics(uri).map((d) => `${d.source} ${String(d.code)} ${d.message}`),
      ).toEqual([`typeshade ${sentence}`]);
    });
  }
});

describe("a builtin's scalar overload returns ScalarOf, and the type it gives is the compiler's (change 0063)", () => {
  const programOf = (ret: string, expression: string): string =>
    `"use typeshade"\nexport function f(a: f32, b: f32, i: i32, u: u32, d: f64, c: bool): ${ret} {\n  return ${expression}\n}\n`;
  const errorsOf = (source: string): string[] =>
    compile(source)
      .diagnostics.filter((x) => x.category === 'error')
      .map((x) => `${x.code} ${x.message}`);

  const CALLS: readonly (readonly [string, string, string, string])[] = [
    ['atan2(a, b)', 'f32', 'f32', 'u32'],
    ['atan2(2., 3.)', 'f32', 'number', ''],
    ['atan2(2., a)', 'f32', 'f32', 'i32'],
    ['clamp(i, 0, 10)', 'i32', 'i32', 'f32'],
    ['clamp(0.5, 0., a)', 'f32', 'f32', 'u32'],
    ['min(u, u)', 'u32', 'u32', 'i32'],
    ['max(d, 1.)', 'f64', 'f64', 'f32'],
    ['abs(i)', 'i32', 'i32', 'f32'],
    ['select(a, b, c)', 'f32', 'f32', 'i32'],
    ['fma(1., 2., a)', 'f32', 'f32', 'u32'],
  ];

  for (const [expression, compiled, hovered, other] of CALLS) {
    it(`${expression}: ${compiled} to the compiler, ${hovered} in the editor's hover`, () => {
      const source = programOf(compiled, expression);
      expect(errorsOf(source)).toEqual([]);
      expect(compile(source).wgsl).toContain(expression.slice(0, expression.indexOf('(')));
      if (other !== '')
        expect(errorsOf(programOf(other, expression))).toEqual([
          `TS8003 Function "f" return type mismatch: declared ${other}, got ${compiled}.`,
        ]);
      const editor = createTypeshadeLanguageService();
      const uri = '/scalar-of/call.shade.ts';
      editor.openDocument(uri, source);
      expect(editor.getDiagnostics(uri)).toEqual([]);
      const name = expression.slice(0, expression.indexOf('('));
      const hover =
        editor.getHover(uri, editor.positionAt(uri, source.indexOf(`return ${name}`) + 8))
          ?.contents ?? '';
      expect(new RegExp(`function ${name}<[^\\n]*\\): (\\w+)`).exec(hover)?.[1]).toBe(hovered);
      expect(hover).not.toContain('ScalarOf');
    });
  }

  it('ScalarOf written where a shader type is due is refused in both halves, as VecFor2 is', () => {
    for (const type of ['ScalarOf<f32>', 'VecFor2<f32>']) {
      const source = `"use typeshade"\nexport function f(a: f32): f32 {\n  const x: ${type} = a\n  return a\n}\n`;
      const sentence = `TS8002 Type arguments are not supported yet (got "${type.slice(0, type.indexOf('<'))}<...>").`;
      expect(errorsOf(source)).toEqual([sentence]);
      const editor = createTypeshadeLanguageService();
      const uri = '/scalar-of/refused.shade.ts';
      editor.openDocument(uri, source);
      expect(
        editor
          .getDiagnostics(uri)
          .filter((d) => d.source === 'typeshade')
          .map((d) => `${String(d.code)} ${d.message}`),
      ).toEqual([sentence]);
    }
  });
});
