import { FS, OPT } from './ambient-parity-fixtures.js';

export const ROWS_SECOND: readonly (readonly [string, string, 'accept' | 'refuse'])[] = [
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
  ],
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
