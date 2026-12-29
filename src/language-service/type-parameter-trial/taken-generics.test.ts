import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { shader, UNCALLED } from './trial-fixtures.js';

const MIXED = 'T extends f32 | vec2 | vec3';
const PAIR = 'T extends f32 | vec2';
const VECTORS = 'T extends vec2 | vec3';

const BOTH = 'return vec4(e(uv), e(uv.x), 1.);';
const ONE = 'return vec4(e(uv.x));';
const VEC = 'return vec4(e(uv), 1., 1.);';

const fn = (bound: string, body: string, result = 'T'): string =>
  `function e<${bound}>(f: T): ${result} { ${body} }`;

const passThrough = `function k<${PAIR}>(f: T): T { return f; }`;

const untypedChain = (length: number): string =>
  Array.from({ length }, (_, i) => `const a${String(i + 1)} = a${String(i)} * a${String(i)};`).join(
    ' ',
  );

const TAKEN: readonly (readonly [name: string, declarations: string, call: string])[] = [
  ['scalar and vector arithmetic', fn(MIXED, 'return f * f * (3. - 2. * f);'), BOTH],
  ['two scalars', fn('T extends f32 | i32', 'return f * f;'), ONE],
  ['one scalar', fn('T extends f32', 'return f * 2.;'), ONE],
  ['a scalar result of a scalar constraint', fn('T extends f32', 'return f * 2.;', 'f32'), ONE],
  ['a double', fn('T extends f32 | f64', 'return f * f;'), ONE],
  ['the constraint number', fn('T extends number', 'return f * f;'), ONE],
  ['a sum', fn(PAIR, 'return f + f;'), BOTH],
  ['a remainder', fn(PAIR, 'return f % 2.;'), BOTH],
  ['a unary minus', fn(PAIR, 'return -f;'), BOTH],
  ['a sum with a scalar', fn(PAIR, 'return f * f + 1.;'), BOTH],
  [
    'a local and compound assignments',
    fn(PAIR, 'let g: T = f * 2.; g += f; g -= f; g *= 2.; g /= 2.; return -g;'),
    BOTH,
  ],
  ['an untyped local', fn(PAIR, 'const g = f * 2.; return g;'), BOTH],
  [
    'a chain of untyped locals',
    fn(PAIR, `const a0 = f * 2.; ${untypedChain(15)} return a15;`),
    BOTH,
  ],
  [
    'a loop over a list',
    `function e<${PAIR}>(xs: array<T, 2>): T { let s = xs[0] * 2.; for (const x of xs) { s = s + x * 2.; } return s; }`,
    'const xs: array<vec2, 2> = [uv, uv]; return vec4(e(xs), 1., 1.);',
  ],
  ['a conditional', fn(PAIR, 'const b = true; return b ? f * 2. : f;'), BOTH],
  ['a scalar made of the parameter', fn(PAIR, 'return f * length(f * 2.);'), BOTH],
  ['an argument of another generic', `${passThrough}\n${fn(PAIR, 'return k(f * 2.);')}`, BOTH],
  ['a mix with a scalar weight', fn(PAIR, 'return mix(f, f * 2., 0.5);'), BOTH],
  ['a mix of values', fn(PAIR, 'return mix(f, f, 0.5);'), BOTH],
  ['a builtin of an operation', fn(PAIR, 'return abs(f * 2.);'), BOTH],
  ['a maximum with a scalar', fn(PAIR, 'return max(f * 2., 0.5);'), BOTH],
  ['an alias', `type N = f32 | vec2;\n${fn('T extends N', 'return f * 2.;')}`, BOTH],
  [
    'an alias of an alias',
    `type N = f32 | vec2;\ntype M = N | vec3;\n${fn('T extends M', 'return f * 2.;')}`,
    BOTH,
  ],
  [
    'a constraint on another parameter',
    'function e<T extends f32 | vec2, U extends T>(f: U, g: T): U { return f * 2.; }',
    'return vec4(e(uv, uv), e(uv.x, uv.x), 1.);',
  ],
  [
    'integer bit operators',
    fn('T extends u32 | vec2u', 'return ((f << f) | (f >> f)) & (f ^ f);'),
    'return vec4(f32(e(u32(1))), vec2f(e(vec2u(u32(1), u32(2)))), 1.);',
  ],
  [
    'a comparison of two values',
    'function e<T extends f32 | i32>(f: T, g: T): bool { return f < g; }',
    'return vec4(select(0., 1., e(uv.x, uv.y)));',
  ],
  [
    'a matrix',
    fn('T extends f32 | mat2x2', 'return f * 2.;'),
    'return vec4(e(mat2x2(1., 0., 0., 1.)) * uv, e(uv.x), 1.);',
  ],
  [
    'a function that takes a function',
    `function e<${PAIR}>(f: T, g: (x: T) => T): T { return g(f * 2.) * f; }`,
    'return vec4(e(uv, (x) => x * 2.), 1., 1.);',
  ],
  [
    'a generic class',
    `class B<${PAIR}> { v: T; constructor(v: T) { this.v = v * 2.; } get d(): T { return this.v * 2.; } m(): T { return this.d * 2.; } }`,
    'const b = new B<vec2>(uv); return vec4(b.m(), 1., 1.);',
  ],
  [
    'a generic method',
    `class B { e<${PAIR}>(f: T): T { return f * 2.; } }`,
    'const b = new B(); return vec4(b.e(uv), b.e(uv.x), 1.);',
  ],
  [
    'a static generic method',
    `class B { static e<${PAIR}>(f: T): T { return f * 2.; } }`,
    'return vec4(B.e(uv), B.e(uv.x), 1.);',
  ],
  ['an arrow function', `const e = <${PAIR}>(f: T): T => f * 2.;`, BOTH],
  [
    'a namespace',
    `namespace N { export function e<${PAIR}>(f: T): T { return f * 2.; } }`,
    'return vec4(N.e(uv), N.e(uv.x), 1.);',
  ],
  ['vectors', fn(VECTORS, 'return f * f * (3. - 2. * f);'), VEC],
  ['a mix of vectors', fn(VECTORS, 'return mix(f, f * 2., 0.5);'), VEC],
  ['a minimum of vectors', fn(VECTORS, 'return min(f, f * 2.);'), VEC],
  ['a maximum of vectors', fn(VECTORS, 'return max(f * 2., f);'), VEC],
  ['a step of vectors', fn(VECTORS, 'return step(f, f * 2.);'), VEC],
  [
    'a distance of vectors',
    fn(VECTORS, 'return distance(f, f * 2.);', 'f32'),
    'return vec4(e(uv));',
  ],
];

describe('arithmetic on a numeric type parameter (Rule 12.7)', () => {
  it.each(TAKEN)('is taken by both halves in a generic that is called: %s', (_, decls, call) => {
    bothTake(shader(decls, call));
  });

  it.each(TAKEN)('is taken by both halves in a generic that nothing calls: %s', (_, decls) => {
    const { result } = bothTake(shader(decls, UNCALLED));
    expect(result.module?.funcs.map(({ name }) => name)).toEqual(['fs']);
  });

  it.each([
    ['a scalar local', fn(PAIR, 'const g: f32 = f * 2.; return f;'), ONE],
    ['a comparison with a scalar', fn(PAIR, 'if (f * 2. > 1.) { return f; } return f;'), ONE],
    ['a vector local', fn(PAIR, 'const w: vec2 = f * 2.; return f;'), VEC],
  ])('follows the calls that the program makes: %s', (_, decls, call) => {
    bothTake(shader(decls, call));
  });

  it('leaves arithmetic outside a generic as it was', () => {
    bothTake(
      shader(
        '',
        'const m = mat2x2(1., 0., 0., 1.); return vec4(select(m, m * 2., true) * uv, 1., 1.);',
      ),
    );
  });
});
