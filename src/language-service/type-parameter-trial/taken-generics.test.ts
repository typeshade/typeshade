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

const fn2 = (parameter: string, body: string): string =>
  `function e<${PAIR}>(f: T, ${parameter}): T { ${body} }`;

const takes = (type: string): string => `function k(x: ${type}): f32 { return 1.; }`;
const calls = (argument: string): string => fn(PAIR, `k(${argument}); return f;`);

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
  ['an arrow function in parentheses', `const e = (<${PAIR}>(f: T): T => f * 2.);`, BOTH],
  ['a function expression', `const e = function <${PAIR}>(f: T): T { return f * 2.; };`, BOTH],
  ['a parameter with a default', fn2('k: f32 = 2.', 'return f * k;'), BOTH],
  ['an optional parameter', fn2('k?: f32', 'return f * (k ?? 2.);'), BOTH],
  [
    'a function parameter with no result',
    fn2('g: (x: T) => void', 'g(f * 2.); return f * 2.;'),
    'return vec4(e(uv, (x) => {}), 1., 1.);',
  ],
  [
    'a function parameter in parentheses',
    fn2('g: ((x: T) => T)', 'return g(f * 2.);'),
    'return vec4(e(uv, (x) => x * 2.), 1., 1.);',
  ],
  ['a constraint in parentheses', fn('T extends (f32 | vec2)', 'return f * 2.;'), BOTH],
  ['a member written twice', fn('T extends f32 | vec2 | f32', 'return f * 2.;'), BOTH],
  ['a type claim', fn(PAIR, 'return f * 2. satisfies T;'), BOTH],
  ['a type claim of the parameter', fn(PAIR, 'return (f * 2.) as T;'), BOTH],
  [
    'a tuple',
    `function e<${PAIR}>(p: [T, T]): T { return p[0] * 2. + p[1]; }`,
    'const p: [vec2, vec2] = [uv, uv]; return vec4(e(p), 1., 1.);',
  ],
  [
    'a generic method of a generic class',
    `class B<${PAIR}> { v: T; constructor(v: T) { this.v = v; } e<U extends f32 | vec2>(x: U): U { return x * 2.; } }`,
    'const b = new B<vec2>(uv); return vec4(b.e(uv), b.e(uv.x), 1.);',
  ],
  ['a list', fn(PAIR, 'const xs: array<T, 2> = [f * 2., f]; return xs[0];'), BOTH],
  [
    'a namespace',
    `namespace N { export function e<${PAIR}>(f: T): T { return f * 2.; } }`,
    'return vec4(N.e(uv), N.e(uv.x), 1.);',
  ],
  [
    'the result of a local function that writes no type',
    fn(PAIR, 'function h() { return f * 2.; } return h();'),
    BOTH,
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
    ['a default that fits one member', fn2('g: T = 2.', 'return f * g;'), ONE],
    ['a step by one', fn(PAIR, 'let g: T = f; g++; ++g; return g;'), ONE],
    ['an equality', fn(PAIR, 'const same = f * f === vec2(1.); return f;'), VEC],
    ['a type claim', fn(PAIR, 'const w = (f * 2.) as vec2; return f;'), VEC],
    ['a component', fn(PAIR, 'return (f * 2.).x;', 'f32'), 'return vec4(e(uv));'],
    ['an element', fn(PAIR, 'return (f * 2.)[0];', 'f32'), 'return vec4(e(uv));'],
    [
      'an argument of a function',
      `function k(x: vec2): vec2 { return x; }\n${fn(PAIR, 'return k(k(f * 2.));', 'vec2')}`,
      VEC,
    ],
    [
      'an argument of a constructor',
      `class V { x: vec2; constructor(x: vec2) { this.x = x; } }\n${fn(PAIR, 'const v = new V(f * 2.); return v.x;', 'vec2')}`,
      VEC,
    ],
    ['the vector of a double', fn('T extends f32 | vec2d', 'return f * f;'), ONE],
    [
      'an argument that reads no parameter',
      `function one(): f32 { return 1.; }\n${fn2('g: (x: T) => T', 'return g(one());')}`,
      'return vec4(e(uv.x, (x) => x));',
    ],
    [
      'the result of a local function',
      fn(PAIR, 'function h() { return f * 2.; } const k: vec2 = h(); return k;', 'vec2'),
      VEC,
    ],
    [
      'the result of a method that writes no type',
      `class B<${PAIR}> { v: T; constructor(v: T) { this.v = v; } d() { return this.v * 2.; } m(): T { return this.d() * 2.; } }`,
      'const b = new B<vec2>(uv); return vec4(b.m(), 1., 1.);',
    ],
    [
      'the result of an accessor that writes no type',
      `class B<${PAIR}> { v: T; constructor(v: T) { this.v = v; } get d() { return this.v * 2.; } m(): T { return this.d * 2.; } }`,
      'const b = new B<vec2>(uv); return vec4(b.m(), 1., 1.);',
    ],
    ['an argument that is a component', `${takes('f32')}\n${calls('(f * 2.).x')}`, VEC],
    ['an argument that is an element', `${takes('f32')}\n${calls('(f * 2.)[0]')}`, VEC],
    ['an argument with a type claim', `${takes('vec2')}\n${calls('(f * 2.) as vec2')}`, VEC],
    ['an argument that satisfies', `${takes('vec2')}\n${calls('f * 2. satisfies vec2')}`, VEC],
    [
      'an argument that is an object',
      `class S { a: vec2 = vec2(1.); }\n${takes('S')}\n${calls('{ a: f * 2. }')}`,
      VEC,
    ],
    [
      'an argument that is a function',
      `function k(g: (x: f32) => f32): f32 { return g(1.); }\n${calls('(x: f32): f32 => f')}`,
      ONE,
    ],
    [
      'the fields of an object',
      `class S { a: vec2 = vec2(1.); b: vec2 = vec2(1.); }\n${fn(PAIR, 'const b = f * 2.; const s: S = { a: f * 2., b }; return f;')}`,
      VEC,
    ],
    [
      'a field that a constructor of a generic class sets',
      `class B<${PAIR}> { v: T; k: T = 2.; constructor(v: T) { this.v = v; } }`,
      'const b = new B<f32>(uv.x); return vec4(b.k);',
    ],
    [
      'a field of a generic class with no constructor',
      `class B<${PAIR}> { k: T = 2.; f(x: T): T { return x; } }`,
      'const b = new B<f32>(); return vec4(b.k);',
    ],
  ])('follows the calls that the program makes: %s', (_, decls, call) => {
    bothTake(shader(decls, call));
  });

  it.each([
    ['the generic', 'function value0<T extends f32 | vec2>(f: T): T { return f * 2.; }'],
    [
      'a constant',
      'const typeParameterTrial0 = 1.;\nfunction e<T extends f32 | vec2>(f: T): T { return f * typeParameterTrial0; }',
    ],
    [
      'a function',
      'function typeParameterTrial0(x: f32): f32 { return x; }\nfunction e<T extends f32 | vec2>(f: T): T { return f * typeParameterTrial0(2.); }',
    ],
  ])('gives its own names to what it adds, whatever the name of %s', (_, declarations) => {
    bothTake(shader(declarations, UNCALLED));
  });

  it('judges a shorthand field by the value that it names', () => {
    const holder = 'class S { a: vec2 = vec2(1.); b: vec2 = vec2(1.); }';
    const body = 'const b = f * 2.; const s: S = { a: vec2(1.), b }; return f;';
    bothTake(shader(`${holder}\n${fn('T extends vec2', body)}`, UNCALLED));
  });

  it('judges a generic in a clause of a switch', () => {
    const inner = 'const g = <T extends f32 | vec2>(f: T): T => f * 2.; return 1.;';
    const pick = `function pick(n: i32): f32 { switch (n) { case 1: ${inner} default: return 0.; } }`;
    bothTake(shader(pick, UNCALLED));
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
