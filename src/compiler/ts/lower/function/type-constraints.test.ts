import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { takesAsTypeScript } from '../../../../testing/typescript-value.js';

const program = (body: string, top = ''): string =>
  `"use typeshade";\n${top}\nexport function h(x: f32): f32 {\n${body}\n}\n`;

const does = (parameter: string, of: string, bound: string, actual: string): string =>
  `"${parameter}" of "${of}" extends ${bound}, and this call makes it ${actual}, which does not fit.`;

const ID = 'function id<T extends vec2>(v: T): T { return v; }\n';

const TYPES = `interface Shape { area(): f32; }
interface HasX { x: f32; w?: f32; }
class P { constructor(public x: f32) {} }
class Q extends P { constructor(x: f32, public y: f32) { super(x); } }
class S { constructor(public x: f32) {} area(): f32 { return this.x; } }
class G { constructor(public a: f32) {} get x(): f32 { return this.a; } }
class R { constructor(public z: f32) {} }
type Alias = f32 | vec2;
type Nested = (Alias) | bool;
`;

const ARGUMENTS = {
  f32: 'uv.x',
  i32: 'i32(uv.x)',
  u32: 'u32(uv.x)',
  bool: 'uv.x > 1.',
  vec2: 'uv',
  vec3: 'vec3(uv, 1.)',
  vec2i: 'vec2i(1, 2)',
  mat2x2: 'mat2x2(1., 0., 0., 1.)',
  'array<f32, 2>': 'array<f32, 2>(1., 2.)',
  'array<f32, 3>': 'array<f32, 3>(1., 2., 3.)',
  P: 'new P(1.)',
  Q: 'new Q(1., 2.)',
  S: 'new S(1.)',
  G: 'new G(1.)',
  R: 'new R(1.)',
  f64: 'f64(uv.x)',
  vec2f64: 'vec2f64(f64(uv.x), f64(uv.y))',
  vec3f64: 'vec3f64(f64(1.), f64(2.), f64(3.))',
  'mat2x2<f64>': 'mat2<f64>(f64(1.), f64(0.), f64(0.), f64(1.))',
  'array<f64, 2>': 'array<f64, 2>(f64(1.), f64(2.))',
  'array<vec2f64, 1>': 'array<vec2f64, 1>(vec2f64(f64(1.), f64(2.)))',
} as const;

type Argument = keyof typeof ARGUMENTS;

const NUMBERS: readonly Argument[] = ['f32', 'i32', 'u32', 'f64'];

const FITS: readonly (readonly [bound: string, fits: readonly Argument[]])[] = [
  ['f32', NUMBERS],
  ['i32', NUMBERS],
  ['number', NUMBERS],
  ['bool', ['bool']],
  ['vec2', ['vec2']],
  ['mat2x2', ['mat2x2']],
  ['array<f32, 2>', ['array<f32, 2>', 'array<f64, 2>']],
  ['f64', NUMBERS],
  ['vec2f64', ['vec2f64']],
  ['mat2<f64>', ['mat2x2<f64>']],
  ['array<f64, 2>', ['array<f32, 2>', 'array<f64, 2>']],
  ['array<vec2f64, 1>', ['array<vec2f64, 1>']],
  ['vec2 | vec2f64', ['vec2', 'vec2f64']],
  ['Alias', [...NUMBERS, 'vec2']],
  ['Nested', [...NUMBERS, 'bool', 'vec2']],
  ['f32 | undefined', NUMBERS],
];

const calls = (bound: string, given: readonly Argument[]): string =>
  `"use typeshade";\n${TYPES}function id<T extends ${bound}>(v: T): T { return v; }\n` +
  `@fragment export function fs(uv: location<0, vec2>): vec4 {\n` +
  given.map((argument, i) => `const q${i} = id(${ARGUMENTS[argument]});\n`).join('') +
  'return vec4(1.);\n}\n';

describe('a type argument fits the constraint of its type parameter (issue 2434, Rule 12.7)', () => {
  for (const [bound, fits] of FITS) {
    it(`extends ${bound}: both halves take the same types and refuse the others`, () => {
      const differs = (Object.keys(ARGUMENTS) as Argument[]).filter((a) => !fits.includes(a));
      expect(differs.length).toBeGreaterThan(0);
      bothTake(calls(bound, fits));
      bothRefuse(
        calls(bound, differs),
        'TS8003',
        differs.map((argument) => does('T', 'id', bound, argument)),
      );
    });
  }

  const REFUSED: readonly (readonly [string, string, string])[] = [
    [
      'a call of a function of the module',
      program('return id(x);', ID),
      does('T', 'id', 'vec2', 'f32'),
    ],
    ['a call of a local function', program(`${ID}return id(x);`), does('T', 'id', 'vec2', 'f32')],
    ['a written type argument', program('return id<f32>(x);', ID), does('T', 'id', 'vec2', 'f32')],
    [
      'a constraint that names another type parameter',
      program(
        'return pick(x, vec2(x, x));',
        'function pick<A, B extends A>(a: A, b: B): A { return a; }',
      ),
      does('B', 'pick', 'A', 'vec2'),
    ],
    [
      'the second type parameter',
      program(
        'return pick(x, x > 1.);',
        'function pick<A extends number, B extends number>(a: A, b: B): A { return a; }',
      ),
      does('B', 'pick', 'number', 'bool'),
    ],
  ];
  for (const [name, source, sentence] of REFUSED) {
    it(`refuses ${name} in both halves`, () => {
      bothRefuse(source, 'TS8003', sentence);
    });
  }

  it('points at the argument that settles the type parameter, and at a written type argument', () => {
    const at = (source: string): string => {
      const { result } = bothRefuse(source, 'TS8003', does('T', 'id', 'vec2', 'f32'));
      const { start, length } = result.diagnostics[0]!;
      return source.slice(start, start + length);
    };
    expect(at(program('return id(x * 2.);', ID))).toBe('x * 2.');
    expect(at(program('return id<f32>(x);', ID))).toBe('f32');
  });

  const TAKEN: readonly (readonly [string, number, string])[] = [
    [
      'an interface with the name of a type parameter of the calling function',
      2.5,
      program(
        'return g(x > 1., x);',
        'interface K { a: f32; }\nclass P { constructor(public a: f32) {} }\n' +
          'function f<T extends K>(v: T): f32 { return v.a; }\nfunction g<K>(u: K, y: f32): f32 { return f(new P(y)); }',
      ),
    ],
    [
      'an alias of an alias that a type parameter of the same function shadows',
      1,
      program(
        'return g(x > 1., x);',
        'type V = f32;\ntype B = V;\nfunction g<V, T extends B>(v: V, u: T): f32 { return 1.; }',
      ),
    ],
    [
      'a class that lacks only the optional members of the constraint',
      2.5,
      program(
        'return f(new C(x));',
        'class P { constructor(public a: f32, public b?: f32) {} }\nclass C { constructor(public a: f32) {} }\n' +
          'function f<T extends P>(t: T): f32 { return t.a; }',
      ),
    ],
    [
      'an alias with the name of a type parameter of the calling function',
      2.5,
      program(
        'return g(x > 1., x);',
        'type V = f32;\nfunction f<T extends V>(v: T): f32 { return f32(v); }\n' +
          'function g<V>(u: V, y: f32): f32 { return f(y); }',
      ),
    ],
    [
      'another type parameter as the constraint',
      2.5,
      program('return pick(x, 2.);', 'function pick<A, B extends A>(a: A, b: B): A { return a; }'),
    ],
    [
      'a class with the generic class of the constraint',
      2.5,
      program(
        'return get(new Box(x));',
        'class Box<T> { constructor(public v: T) {} }\nfunction get<B extends Box<f32>>(b: B): f32 { return b.v; }',
      ),
    ],
    [
      'an object literal whose members the constraint names',
      3.5,
      program(
        'const o = { a: x, m(): f32 { return 1.; } };\nreturn get(o);',
        'interface Has { a: f32; m(): f32; }\nfunction get<B extends Has>(b: B): f32 { return b.a + b.m(); }',
      ),
    ],
    [
      'a function argument that settles the type parameter',
      2.5,
      program(
        'return ap((v: f32) => v, x);',
        'function ap<T extends f32>(f: (v: T) => T, v: T): T { return f(v); }',
      ),
    ],
    [
      'a type parameter named like an alias of the file',
      1,
      program(
        'return g(x);',
        'type V = vec2;\nfunction g<V>(u: V): f32 {\nfunction id<T extends V>(v: T): f32 { return 1.; }\nreturn id(u);\n}',
      ),
    ],
  ];
  it('leaves to the editor a constraint that names members, which a brand or a Record can hold', () => {
    const taken = (declarations: string, body: string): void => {
      bothTake(
        `"use typeshade";\n${declarations}\n@fragment export function fs(uv: location<0, vec2>): vec4 {\n${body}\n}\n`,
      );
    };
    const KEYS = 'type Ch = "a" | "b";\nclass S { constructor(public a: f32, public b: f32) {} }\n';
    taken(
      `${KEYS}function first<T extends { a: f32 }>(v: T): f32 { return v.a; }`,
      'const r: Record<Ch, f32> = { a: 1., b: 2. };\nreturn vec4(first(r));',
    );
    taken(
      `${KEYS}function sum<T extends Record<Ch, f32>>(v: T): f32 { return v.a + v.b; }`,
      'return vec4(sum(new S(1., 2.)));',
    );
    taken(
      'interface Metres { readonly unit: "m"; }\ntype Len = f32 & Metres;\nfunction pass<T extends Metres>(v: T): f32 { return 1.; }',
      'const a = 1. as Len;\nreturn vec4(pass(a));',
    );
  });

  it('does not judge a type parameter that a callback settles', () => {
    bothTake(
      program(
        'return ap(g, x);',
        'function g(v: vec2): f32 { return v.x; }\nfunction ap<T extends vec2>(cb: (v: T) => f32, d: f32): f32 { return d; }',
      ),
    );
  });

  it('does not judge a type parameter that a callback settles after an optional value', () => {
    bothTake(
      program(
        'return ap(undefined, g) + x;',
        'interface HasX { x: f32; }\nfunction g(b: HasX): f32 { return b.x; }\n' +
          'function ap<T extends vec2>(o: T | undefined, cb: (v: T) => f32): f32 { return o === undefined ? 0. : cb(o); }',
      ),
    );
  });

  it('takes a class of a namespace that an alias of the file shares its name with', () => {
    const V = 'export class V { constructor(public x: f32) {} }';
    const id = 'export function id<T extends V>(v: T): f32 { return v.x; }';
    for (const [path, namespaces] of [
      ['N', `namespace N {\n${V}\n${id}\n}`],
      ['N', `namespace N { ${V} }\nnamespace N { ${id} }`],
      ['N.M', `namespace N.M { ${V} }\nnamespace N.M { ${id} }`],
    ] as const) {
      bothTake(program(`return ${path}.id(new ${path}.V(x));`, `type V = vec3;\n${namespaces}`));
    }
  });

  it('takes an array of an alias whose target a type parameter of the function shadows', () => {
    bothTake(
      program(
        'const a: array<vec2, 2> = [vec2(x, x), vec2(x, x)];\nreturn g(x, a);',
        'type V = vec2;\ntype B = V;\nfunction g<V, T extends array<B, 2>>(v: V, u: T): f32 { return 1.; }',
      ),
    );
  });

  it('names an object literal as one', () => {
    bothRefuse(
      program(
        'const o = { a: x, m(): f32 { return 1.; } };\nreturn f(o);',
        'function f<T extends vec2>(v: T): f32 { return 1.; }',
      ),
      'TS8003',
      does('T', 'f', 'vec2', 'an object literal'),
    );
  });

  it('takes a value with a `length`, and a base interface whose members a class has', () => {
    bothTake(
      program(
        'const len = <T extends { length: number }>(v: T): f32 => 1.;\n' +
          'return size(array<f32, 2>(x, x)) + len(array<f32, 2>(x, x)) + area(new S(x));',
        'interface HasLength { readonly length: number; }\nfunction size<T extends HasLength>(v: T): f32 { return 1.; }\n' +
          'interface HasX { x: f32; }\ninterface Shape extends HasX { area(): f32; }\n' +
          'class S { constructor(public x: f32) {} area(): f32 { return this.x; } }\n' +
          'function area<T extends Shape>(v: T): f32 { return v.area(); }',
      ),
    );
  });

  for (const [name, want, source] of TAKEN) {
    it(`takes ${name}, with the value TypeScript gives`, () => {
      takesAsTypeScript(source, 'h', [2.5], want);
    });
  }
});
