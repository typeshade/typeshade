import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../testing/both-halves.js';
import { shader, UNCALLED } from './trial-fixtures.js';

const LEFT =
  "typescript 2362: The left-hand side of an arithmetic operation must be of type 'any', 'number', 'bigint' or an enum type.";
const RIGHT =
  "typescript 2363: The right-hand side of an arithmetic operation must be of type 'any', 'number', 'bigint' or an enum type.";
const VEC = 'return vec4(e(uv), 1., 1.);';
const NOT_T = "typescript 2322: Type 'number' is not assignable to type 'T'.";

interface Refused {
  readonly name: string;
  readonly declares: string;
  readonly uncalled: readonly string[];
  readonly call?: string;
  readonly refusal?: readonly [code: string, sentence: string];
}

const REFUSED: readonly Refused[] = [
  {
    name: 'a length for the parameter',
    declares: 'function e<T extends f32 | vec2>(f: T): T { return 2. * length(f * 2.); }',
    uncalled: [NOT_T, LEFT],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: ['TS8003', 'Function "e" return type mismatch: declared vec2, got f32.'],
  },
  {
    name: 'an object for the parameter',
    declares: 'function e<T extends f32 | vec2>(f: T): T { return { a: f * 2. }; }',
    uncalled: ["typescript 2322: Type '{ a: number; }' is not assignable to type 'T'.", LEFT],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: ['TS8022', 'Object literal { a } does not match a known struct.'],
  },
  {
    name: 'a scalar arm of a conditional',
    declares:
      'function e<T extends f32 | vec2>(f: T): T { const b = true; return b ? f * 2. : 1.; }',
    uncalled: [LEFT, NOT_T, NOT_T],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: ['TS8003', 'Ternary arm type mismatch: vec2 vs f32.'],
  },
  {
    name: 'a compound assignment to a scalar',
    declares: 'function e<T extends f32 | vec2>(f: T): T { let s: f32 = 1.; s *= f; return f; }',
    uncalled: [RIGHT],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: [
      'TS8003',
      'Type mismatch: cannot *= f32 and vec2. The result would be vec2, which does not fit the f32 target; assign it to a vector, or reduce the vector to a scalar first.',
    ],
  },
  {
    name: 'a compound assignment of a longer vector',
    declares:
      'function e<T extends f32 | vec2>(f: T): T { let g: T = f; g *= vec3(1.); return g; }',
    uncalled: [LEFT],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: ['TS8003', 'Type mismatch: cannot *= vec2 and vec3. Vectors must have the same size.'],
  },
  {
    name: 'a sum of two parameters',
    declares:
      'function e<T extends f32 | vec2, U extends f32 | vec2>(f: T, g: U): T { return f * 2. + g; }',
    uncalled: [LEFT, "typescript 2365: Operator '+' cannot be applied to types 'number' and 'U'."],
  },
  {
    name: 'a product with a longer vector in a local',
    declares: 'function e<T extends f32 | vec2>(f: T): T { const a = f * vec3(1.); return f; }',
    uncalled: [LEFT],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: ['TS8003', 'Type mismatch: cannot * vec2 and vec3. Vectors must have the same size.'],
  },
  {
    name: 'a vector result of an untyped local',
    declares: 'function e<T extends f32 | vec2>(f: T): vec3 { const h = f * 2.; return h; }',
    uncalled: [LEFT, "typescript 2322: Type 'number' is not assignable to type 'vec3'."],
    call: 'return vec4(e(uv), 1.);',
    refusal: ['TS8003', 'Function "e" return type mismatch: declared vec3, got vec2.'],
  },
  {
    name: 'a scalar local of an untyped local',
    declares:
      'function e<T extends f32 | vec2>(f: T): T { const h = f * 2.; const g: f32 = h; return f; }',
    uncalled: [LEFT],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: [
      'TS8003',
      'Type mismatch: cannot let/const g f32 and vec2. A vector combines with a scalar of its element type only through + - * / %; splat the scalar with vec2(x) to get a vector.',
    ],
  },
  {
    name: 'an instance of a scalar',
    declares: `function k<T extends f32 | vec2>(f: T): T { return f; }
function e<T extends f32 | vec2>(f: T): T { return k<f32>(f * 2.); }`,
    uncalled: ["typescript 2322: Type 'f32' is not assignable to type 'T'.", LEFT],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: ['TS8003', 'Argument 1 of "k" type mismatch.'],
  },
  {
    name: 'a comparison with a scalar',
    declares:
      'function e<T extends f32 | vec2>(f: T): T { if (f * 2. > 1.) { return f; } return f; }',
    uncalled: [LEFT],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: [
      'TS8003',
      'Type mismatch: cannot compare vec2 and f32. A vector combines with a scalar of its element type only through + - * / %; splat the scalar with vec2(x) to get a vector.',
    ],
  },
  {
    name: 'a vector made of the parameter',
    declares:
      'function e<T extends f32 | vec2>(f: T): T { const v: vec3 = vec3(f * 2.); return f; }',
    uncalled: [LEFT],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: ['TS8019', 'Vector constructor component count mismatch.'],
  },
  {
    name: 'a logical not',
    declares: 'function e<T extends f32 | vec2>(f: T): T { return !(f * 2.); }',
    uncalled: ["typescript 2322: Type 'boolean' is not assignable to type 'T'.", LEFT],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: ['TS8003', 'Unary "!" requires a bool operand, got vec2.'],
  },
  {
    name: 'a string operand',
    declares: 'function e<T extends f32 | vec2>(f: T): T { return f * "x"; }',
    uncalled: [NOT_T, LEFT, RIGHT],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: [
      'TS8099',
      'A string has no GPU representation: there is nothing for it to be at run time, and no instruction takes one. Text that picks between cases is a key type, a union of string literals the GPU holds as ids, or an enum; text a human reads belongs on the host.',
    ],
  },
  {
    name: 'a scalar for the parameter',
    declares: 'function e<T extends f32 | vec2>(f: T): T { return 1.; }',
    uncalled: [NOT_T],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: ['TS8003', 'Function "e" return type mismatch: declared vec2, got f32.'],
  },
  {
    name: 'a longer vector for the parameter',
    declares: 'function e<T extends f32 | vec2>(f: T): T { return f * vec3(1.); }',
    uncalled: [NOT_T, LEFT],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: ['TS8003', 'Type mismatch: cannot * vec2 and vec3. Vectors must have the same size.'],
  },
  {
    name: 'a scalar result',
    declares: 'function e<T extends f32 | vec2>(f: T): f32 { return f * 2.; }',
    uncalled: [LEFT],
    call: 'return vec4(e(uv));',
    refusal: ['TS8003', 'Function "e" return type mismatch: declared f32, got vec2.'],
  },
  {
    name: 'a scalar local',
    declares: 'function e<T extends f32 | vec2>(f: T): T { const g: f32 = f * 2.; return f; }',
    uncalled: [LEFT],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: [
      'TS8003',
      'Type mismatch: cannot let/const g f32 and vec2. A vector combines with a scalar of its element type only through + - * / %; splat the scalar with vec2(x) to get a vector.',
    ],
  },
  {
    name: 'a scalar parameter of a function',
    declares: `function k(x: f32): f32 { return x; }
function e<T extends f32 | vec2>(f: T): T { k(f * 2.); return f; }`,
    uncalled: [LEFT],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: ['TS8003', 'Argument 1 of "k" type mismatch.'],
  },
  {
    name: 'a product of two parameters',
    declares:
      'function e<T extends f32 | vec2, U extends f32 | vec2>(f: T, g: U): T { return f * g; }',
    uncalled: [NOT_T, LEFT, RIGHT],
  },
  {
    name: 'a builtin that takes no longer vector',
    declares: 'function e<T extends f32 | vec2>(f: T): T { return mix(f, vec3(1.), 0.5); }',
    uncalled: ['typescript 2769: No overload matches this call.'],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: [
      'TS8036',
      'mix takes arguments of one type; the first is vec2, this one vec3. Give the vectors one size.',
    ],
  },
  {
    name: 'a builtin of three components',
    declares: 'function e<T extends f32 | vec2>(f: T): T { return cross(f, f); }',
    uncalled: ['typescript 2769: No overload matches this call.'],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: ['TS8036', 'cross takes two vec3; got vec2.'],
  },
  {
    name: 'a vector that no member has',
    declares: 'function e<T extends f32 | vec2>(f: T): T { const w: vec3 = f * 2.; return f; }',
    uncalled: ["typescript 2322: Type 'number' is not assignable to type 'vec3'.", LEFT],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: [
      'TS8003',
      'Type mismatch: cannot let/const w vec3 and vec2. Vectors must have the same size.',
    ],
  },
  {
    name: 'a vector for a scalar constraint',
    declares: 'function e<T extends f32>(f: T): T { const w: vec2 = f * 2.; return f; }',
    uncalled: ["typescript 2322: Type 'number' is not assignable to type 'vec2'."],
    call: 'return vec4(f32(e(i32(1))));',
    refusal: [
      'TS8003',
      'Type mismatch: cannot * i32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    ],
  },
  {
    name: 'a comparison of the parameter with a scalar',
    declares: 'function e<T extends f32 | vec2>(f: T): T { if (f < 1.) { return f; } return f; }',
    uncalled: ["typescript 2365: Operator '<' cannot be applied to types 'T' and 'number'."],
    call: 'return vec4(e(uv), 1., 1.);',
    refusal: [
      'TS8003',
      'Type mismatch: cannot compare vec2 and f32. A vector combines with a scalar of its element type only through + - * / %; splat the scalar with vec2(x) to get a vector.',
    ],
  },
  {
    name: 'a member of an operation',
    declares: 'function e<T extends f32 | vec2>(f: T): f32 { return (f * 2.).x; }',
    uncalled: [LEFT, "typescript 2339: Property 'x' does not exist on type 'number'."],
  },
  {
    name: 'a product that an integer member refuses',
    declares: 'function e<T extends number>(f: T): T { return f * 2.; }',
    uncalled: [NOT_T],
    call: 'return vec4(f32(e(i32(1))));',
    refusal: [
      'TS8003',
      'Type mismatch: cannot * i32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    ],
  },
  {
    name: 'no constraint',
    declares: 'function e<T>(f: T): T { return f * 2.; }',
    uncalled: [NOT_T, LEFT],
  },
  {
    name: 'a bool member',
    declares: 'function e<T extends bool | vec2>(f: T): T { return f * 2.; }',
    uncalled: [NOT_T, LEFT],
  },
  {
    name: 'a class',
    declares:
      'class B<T extends f32 | vec2> { v: T; constructor(v: T) { this.v = v; } m(): T { return this.v * vec3(1.); } }',
    uncalled: [NOT_T, LEFT],
    call: 'const b = new B<vec2>(uv); return vec4(b.m(), 1., 1.);',
    refusal: ['TS8003', 'Type mismatch: cannot * vec2 and vec3. Vectors must have the same size.'],
  },
  {
    name: 'a method',
    declares: 'class B { m<T extends f32 | vec2>(f: T): T { return f * vec3(1.); } }',
    uncalled: [NOT_T, LEFT],
    call: 'const b = new B(); return vec4(b.m(uv), 1., 1.);',
    refusal: ['TS8003', 'Type mismatch: cannot * vec2 and vec3. Vectors must have the same size.'],
  },
  {
    name: 'a function that takes a function',
    declares: 'function e<T extends f32 | vec2>(f: T, g: (x: T) => f32): T { return g(f * 2.); }',
    uncalled: [
      LEFT,
      "typescript 2345: Argument of type 'number' is not assignable to parameter of type 'T'.",
    ],
    call: 'return vec4(e(uv, (x) => 1.), 1., 1.);',
    refusal: ['TS8003', 'Function "e" return type mismatch: declared vec2, got f32.'],
  },
];

const KEPT: readonly (readonly [name: string, declares: string, codes: readonly number[]])[] = [
  ...(
    [
      ['string', 2322, 2352, 2362],
      ['string[]', 2322, 2352, 2362],
      ['null', 2322, 2352, 2362],
      ['1', 2322, 2362],
      ['f32 | string', 2322, 2362],
    ] as const
  ).map(
    ([type, ...codes]) =>
      [
        `a claim of the type ${type}`,
        `function e<T extends f32 | vec2>(f: T): T { return (f * 2.) as ${type}; }`,
        codes,
      ] as const,
  ),
  [
    'a satisfied type that is no number',
    'function e<T extends f32 | vec2>(f: T): T { const k = f satisfies string; return f; }',
    [1360],
  ],
  ...(
    [
      ['a claim in angle brackets', 'return <string>(f * 2.);', [2322, 2352, 2362]],
      ['a claim read through a name', 'const s = f as unknown as string; return s;', [2322]],
      [
        'a claim read through a call',
        'const k = () => f as unknown as string; return k();',
        [2322],
      ],
      [
        'a wrong default of a local function',
        'const k = (a: f32, b: vec3 = f * 2.): vec3 => b; const q = k(1., vec3(1.)); return f;',
        [2322, 2362],
      ],
    ] as const
  ).map(
    ([name, body, codes]) =>
      [name, `function e<T extends f32 | vec2>(f: T): T { ${body} }`, codes] as const,
  ),
  [
    'an unrelated comparison',
    'function e<T extends f32 | vec2>(f: T): T { { const a = f; } const a = 1; const b = a === 2; return f * 2.; }',
    [2367],
  ],
  ['no constraint', 'function e<T>(f: T): T { return f * 2.; }', [2322, 2362]],
  ['a vector of bool', 'function e<T extends vec2b | vec2>(f: T): T { return f * 2.; }', []],
  [
    'a vector of bool and a scalar',
    'function e<T extends vec2b | f32 | vec2>(f: T): T { return f * 2.; }',
    [2322, 2362],
  ],
  [
    'a sampler',
    'function e<T extends sampler | f32 | vec2>(f: T): T { return f * 2.; }',
    [2322, 2362],
  ],
  [
    'a generic alias with a numeric parameter',
    'type N<K extends f32> = K | vec2;\nfunction e<T extends N<f32>>(f: T): T { return f * 2.; }',
    [2322, 2362],
  ],
  ['a bool member', 'function e<T extends bool | vec2>(f: T): T { return f * 2.; }', [2322, 2362]],
  [
    'a generic alias',
    'type N<K> = K | vec2;\nfunction e<T extends N<f32>>(f: T): T { return f * 2.; }',
    [2322, 2362],
  ],
];

const firstLine = (line: string): string => line.split('\n')[0]!;

describe('a mistake on a numeric type parameter (Rules 12.4, 12.7)', () => {
  it.each(REFUSED)(
    'is reported by TypeScript in a generic that nothing calls: $name',
    ({ declares, uncalled }) => {
      const halves = bothHalves(shader(declares, UNCALLED));
      expect(halves.compiler).toEqual([]);
      expect(halves.editor.map(firstLine)).toEqual([...uncalled]);
    },
  );

  const called = REFUSED.flatMap(({ name, declares, call, refusal }) =>
    call === undefined || refusal === undefined ? [] : [{ name, declares, call, refusal }],
  );

  it.each(called)(
    'is reported once, by the compiler, in a generic that is called: $name',
    ({ declares, call, refusal: [code, sentence] }) => {
      bothRefuse(shader(declares, call), code, sentence);
    },
  );

  const codeOf = (line: string): number => Number(/^typescript (\d+):/.exec(line)?.[1]);

  it.each(KEPT)('that no error of the compiler covers stays reported: %s', (_, declares, codes) => {
    for (const body of [VEC, UNCALLED]) {
      const halves = bothHalves(shader(declares, body));
      expect(halves.compiler).toEqual([]);
      expect(halves.editor.map(codeOf)).toEqual([...codes]);
    }
  });

  it.each([UNCALLED, 'return vec4(e(uv, 1.), 1., 1.);'])(
    'stays reported when a member of the constraint has no constraint: %s',
    (body) => {
      const declares = 'function e<U, T extends U | vec2>(f: T, g: U): T { return f * 2.; }';
      const { compiler, editor } = bothHalves(shader(declares, body));
      expect(compiler).toEqual([]);
      expect(editor.map(codeOf)).toEqual([2322, 2362]);
    },
  );

  it('reads type parameters that extend each other once', () => {
    const cycle = 'function e<T extends U, U extends T>(f: T, g: U): T { return f * 2.; }';
    const { compiler, editor } = bothHalves(shader(cycle, UNCALLED));
    expect(compiler).toEqual([
      'typeshade TS8002: Type parameter "T" extends itself: its constraint, U, leads back to "T". Write <T>.',
    ]);
    expect(editor.map(firstLine)).toEqual([...compiler, NOT_T, LEFT]);
  });

  it('reads an alias that names itself once', () => {
    const cycle = 'type N = N | f32;\nfunction e<T extends N>(f: T): T { return f * 2.; }';
    const { compiler, editor } = bothHalves(shader(cycle, UNCALLED));
    expect(compiler).toEqual([
      'typeshade TS8002: Type alias "N" is defined in terms of itself (N -> N), so it names no type.',
    ]);
    expect(editor.map(firstLine)).toEqual([...compiler, NOT_T]);
  });
});
