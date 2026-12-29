import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';

const MIXED = 'T extends f32 | vec2 | vec3';
const PAIR = 'T extends f32 | vec2';

const program = (decls: string, body: string): string =>
  `"use typeshade";\n${decls}\n@fragment export function fs(uv: location<0, vec2>): vec4 {\n${body}\n}\n`;

const BOTH = 'return vec4(e(uv), e(uv.x), 1.);';
const ONE = 'return vec4(e(uv.x));';
const VEC = 'return vec4(e(uv), 1., 1.);';

const fn = (bound: string, body: string, result = 'T'): string =>
  `function e<${bound}>(f: T): ${result} { ${body} }`;

const TAKEN: readonly (readonly [string, string, string])[] = [
  [
    'scalar and vector arithmetic',
    fn(MIXED, 'return f * f * (3. - 2. * f);'),
    'return vec4(e(uv), e(uv.x), 1.);',
  ],
  ['a vector constraint', fn('T extends vec2 | vec3', 'return f * f * (3. - 2. * f);'), VEC],
  ['two scalars', fn('T extends f32 | i32', 'return f * f;'), ONE],
  ['one scalar', fn('T extends f32', 'return f * 2.;'), ONE],
  ['a sum of two values', fn(PAIR, 'return f + f;'), BOTH],
  ['a remainder', fn(PAIR, 'return f % 2.;'), BOTH],
  ['a unary minus', fn(PAIR, 'return -f;'), BOTH],
  [
    'a local and compound assignments',
    fn(PAIR, 'let g: T = f * 2.; g += f; g -= f; g *= 2.; g /= 2.; return -g;'),
    BOTH,
  ],
  ['an untyped local', fn(PAIR, 'const g = f * 2.; return g;'), BOTH],
  [
    'an argument of another generic',
    `function k<${PAIR}>(f: T): T { return f; }\n${fn(PAIR, 'return k(f * 2.);')}`,
    BOTH,
  ],
  ['a mix with a scalar weight', fn(PAIR, 'return mix(f, f * 2., 0.5);'), BOTH],
  ['a mix of values', fn(PAIR, 'return mix(f, f, 0.5);'), BOTH],
  ['a builtin of an operation', fn(PAIR, 'return abs(f * 2.);'), BOTH],
  ['a minimum with a scalar', fn(PAIR, 'return max(f * 2., 0.5);'), BOTH],
  [
    'a constraint through an alias',
    `type N = f32 | vec2;\n${fn('T extends N', 'return f * 2.;')}`,
    BOTH,
  ],
  [
    'a constraint on another parameter',
    `function e<T extends f32 | vec2, U extends T>(f: U, g: T): U { return f * 2.; }`,
    'return vec4(e(uv, uv), e(uv.x, uv.x), 1.);',
  ],
  [
    'integer bit operators',
    fn('T extends u32 | vec2u', 'return ((f << f) | (f >> f)) & (f ^ f);'),
    'return vec4(f32(e(u32(1))), vec2f(e(vec2u(u32(1), u32(2)))), 1.);',
  ],
  [
    'a comparison of two values',
    `function e<T extends f32 | i32>(f: T, g: T): bool { return f < g; }`,
    'return vec4(select(0., 1., e(uv.x, uv.y)));',
  ],
  [
    'a matrix constraint',
    fn('T extends f32 | mat2x2', 'return f * 2.;'),
    'return vec4(e(mat2x2(1., 0., 0., 1.)) * uv, e(uv.x), 1.);',
  ],
  ['a vector result of a member', fn(PAIR, 'const w: vec2 = f * 2.; return f;'), VEC],
  ['a double', fn('T extends f32 | f64', 'return f * f;'), ONE],
  [
    'a field of a generic class',
    `class B<${PAIR}> { v: T; constructor(v: T) { this.v = v; } twice(): T { return this.v * 2.; } }`,
    'const b = new B<vec2>(uv); return vec4(b.twice(), 1., 1.);',
  ],
  [
    'a generic method',
    `class B { e<${PAIR}>(f: T): T { return f * 2.; } }`,
    'const b = new B(); return vec4(b.e(uv), b.e(uv.x), 1.);',
  ],
  ['a generic that nothing calls', fn(PAIR, 'return f * f + 1.;'), 'return vec4(uv, 1., 1.);'],
  ['a scalar result of a scalar constraint', fn('T extends f32', 'return f * 2.;', 'f32'), ONE],
];

describe('arithmetic on a numeric type parameter (Rule 12.7)', () => {
  it.each(TAKEN)('is taken by both halves: %s', (_name, decls, body) => {
    bothTake(program(decls, body));
  });
});

const mismatch = (decl: string, body: string): readonly string[] =>
  bothHalves(program(decl, body)).editor;

describe('a mistake on a numeric type parameter stays refused (Rules 12.4, 12.7)', () => {
  it.each([
    [
      'a scalar returned for a vector',
      fn(PAIR, 'return 1.;'),
      'Function "e" return type mismatch: declared vec2, got f32.',
    ],
    [
      'a vector of another size',
      fn(PAIR, 'return f * vec3(1.);'),
      'Type mismatch: cannot * vec2 and vec3. Vectors must have the same size.',
    ],
    [
      'a scalar result for a vector',
      fn(PAIR, 'return f * 2.;', 'f32'),
      'Function "e" return type mismatch: declared f32, got vec2.',
    ],
  ])('once, by the compiler: %s', (_name, decl, sentence) => {
    bothRefuse(
      program(decl, decl.includes('): f32') ? 'return vec4(e(uv));' : VEC),
      'TS8003',
      sentence,
    );
  });

  it.each([
    ['a string operand', fn(PAIR, 'return f * "x";'), 2363],
    ['a scalar returned for the parameter', fn(PAIR, 'return 1.;'), 2322],
    ['a vector of another size', fn(PAIR, 'return f * vec3(1.);'), 2322],
    ['a scalar result', fn(PAIR, 'return f * 2.;', 'f32'), 2362],
    ['a local of a scalar type', fn(PAIR, 'const g: f32 = f * 2.; return f;'), 2362],
    [
      'a scalar parameter',
      `function k(x: f32): f32 { return x; }\n${fn(PAIR, 'k(f * 2.); return f;')}`,
      2362,
    ],
    [
      'two parameters',
      'function e<T extends f32 | vec2, U extends f32 | vec2>(f: T, g: U): T { return f * g; }',
      2322,
    ],
    ['a builtin no member fits', fn(PAIR, 'return mix(f, vec3(1.), 0.5);'), 2769],
    ['a vector-only builtin', fn(PAIR, 'return cross(f, f);'), 2769],
    ['a vector no member has', fn(PAIR, 'const w: vec3 = f * 2.; return f;'), 2362],
    ['a vector for a scalar', fn('T extends f32', 'const w: vec2 = f * 2.; return f;'), 2322],
    ['a length returned for the parameter', fn(PAIR, 'return length(f * 2.);'), 2322],
    ['a comparison with a scalar', fn(PAIR, 'if (f < 1.) { return f; } return f;'), 2365],
    ['no constraint', fn('T', 'return f * 2.;'), 2362],
    ['a bool member', fn('T extends bool | vec2', 'return f * 2.;'), 2362],
    ['a member of an operation', fn(PAIR, 'return (f * 2.).x;', 'f32'), 2339],
  ])('in a generic that nothing calls: %s', (_name, decl, code) => {
    expect(mismatch(decl, 'return vec4(uv, 1., 1.);').join('\n')).toContain(`typescript ${code}:`);
  });
});
