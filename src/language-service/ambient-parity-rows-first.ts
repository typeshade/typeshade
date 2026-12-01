import { FS, OPT } from './ambient-parity-fixtures.js';

export const ROWS_FIRST: readonly (readonly [string, string, 'accept' | 'refuse'])[] = [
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
];
