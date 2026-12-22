import ts from 'typescript';
import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../../../core/passes/opt/optimize.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const program = (classes: string, call: string): string => `"use typeshade"
${classes}
export function t(): f32 { return ${call}; }
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(), 0., 0., 1.); }
`;

const typeScriptValue = (source: string): number => {
  const script = source
    .split('\n')
    .filter((line) => !line.startsWith('@fragment') && !line.startsWith('"use'))
    .join('\n')
    .replace('export ', '');
  const js = ts.transpileModule(script.replace(/array<[^>]*>/g, 'array'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const helpers =
    'const f32 = Math.fround, i32 = (x) => x | 0, u32 = (x) => x >>> 0, array = (...xs) => xs;\n';
  return new Function(`${helpers}${js}\nreturn t();`)() as number;
};

const valuesAt = (source: string): number[] => {
  const { result } = bothTake(source);
  return LEVELS.map((level) =>
    (
      compileModule(optimizeAt(result.module, level), { precision: 'f32' }).fns['t'] as () => number
    )(),
  );
};

const base = (members: string): string =>
  `class B { h(): f32 { return 1.; } m(x): f32 { return f32(x) + this.h(); } ${members} }`;
const NARROWED = 'class C extends B { h(): u32 { return u32(1); } }';
const APPLY = 'function apply(g: (a: f32) => f32): f32 { return g(1.); }';

const ONLY_THERE =
  'Type mismatch: cannot + f32 and u32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).';

const FORMS: readonly (readonly [string, string, number])[] = [
  [
    'an arrow function that calls the copied method',
    'n(): f32 { const g = (y: f32): f32 => y + this.m(u32(1)); return g(1.); }',
    3,
  ],
  [
    'an arrow function handed to a method',
    'p(g: (a: f32) => f32): f32 { return g(1.); } n(): f32 { return this.p((a: f32) => a + this.m(u32(1))); }',
    3,
  ],
  [
    'an arrow function handed to a function of the file',
    'n(): f32 { return apply((a: f32) => a + this.m(u32(1))); }',
    3,
  ],
  [
    'an arrow function handed to an array method',
    'n(): f32 { const xs = array<f32, 2>(1., 2.); return xs.reduce((s, a) => s + a + this.m(u32(1)), 0.); }',
    7,
  ],
  [
    'an arrow function whose own body is the refused one',
    'n(): f32 { const g = (y: f32): f32 => y + this.h(); return g(1.); }',
    2,
  ],
  [
    'an arrow function inside an arrow function',
    'n(): f32 { const g = (y: f32): f32 => { const q = (z: f32): f32 => z + this.m(u32(1)); return q(y); }; return g(1.); }',
    3,
  ],
  [
    'an arrow function inside a copied method',
    'q(x): f32 { const g = (y: f32): f32 => y + this.m(x); return g(1.); } n(): f32 { return this.q(u32(1)); }',
    3,
  ],
  [
    'a generic local function',
    'n(): f32 { const g = <T>(y: T): f32 => this.m(u32(1)); return g(1.); }',
    2,
  ],
  [
    'a local function that takes a function',
    'n(): f32 { const g = (f: (a: f32) => f32): f32 => f(1.) + this.m(u32(1)); return g((a: f32) => a); }',
    3,
  ],
  [
    'an arrow function that nothing calls',
    'n(): f32 { const g = (y: f32): f32 => y + this.m(u32(1)); return 1.; }',
    1,
  ],
  [
    'a method whose callers ask two result types',
    'r() { const z: f32 = this.h(); return 2; } n(): f32 { return f32(u32(1) + this.r()) + this.r() * 1.5; }',
    6,
  ],
];

describe('a body that is refused only in a subclass, inside a function made for it (Rule 8.9)', () => {
  it.each(FORMS)('%s compiles when nothing uses the subclass', (_, members, want) => {
    const source = program(`${APPLY}\n${base(members)}\n${NARROWED}`, 'new B().n()');
    expect(typeScriptValue(source)).toBe(want);
    expect(valuesAt(source)).toEqual([want, want, want]);
  });

  it.each(FORMS.filter(([name]) => !name.includes('result types')))(
    '%s is refused in both halves when the subclass runs it',
    (_, members) => {
      bothRefuse(
        program(`${APPLY}\n${base(members)}\n${NARROWED}`, 'new C().n()'),
        'TS8003',
        ONLY_THERE,
      );
    },
  );

  it('a static method compiles when nothing uses the subclass', () => {
    const source = program(
      'class B { static s(): f32 { return 1.; } static m(x): f32 { return f32(x) + this.s(); } static n(): f32 { const g = (y: f32): f32 => y + this.m(u32(1)); return g(1.); } }\nclass C extends B { static s(): u32 { return u32(1); } }',
      'B.n()',
    );
    expect(typeScriptValue(source)).toBe(3);
    expect(valuesAt(source)).toEqual([3, 3, 3]);
  });

  it.each([
    ['directly', 'k(): f32 { return this.m(u32(1)); }'],
    ['through an arrow function', 'k(): f32 { const g = (): f32 => this.m(u32(1)); return g(); }'],
  ])('a method of the subclass that nothing calls reaches it %s and compiles', (_, caller) => {
    const source = program(
      `${base('')}\nclass C extends B { h(): u32 { return u32(1); } ${caller} }`,
      'new B().m(u32(2))',
    );
    expect(typeScriptValue(source)).toBe(3);
    expect(valuesAt(source)).toEqual([3, 3, 3]);
  });
});

const REFUSED = 'const t = 3000000000 | 0; return f32(t) + f32(x);';
const REFUSAL =
  '"t" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "f32()" does not say which value it means. Write "const t: u32 = 3000000000 | 0" for the u32 value.';
const HANDED =
  'class B { v: f32 = 1.; m(g: (a: f32) => f32): f32 { const t = 3000000000 | 0; return g(f32(t)); } }';

describe('a method that nothing calls and that reaches a copy its declaring class refuses too', () => {
  it.each([
    [
      'of the class itself',
      `class B { m(x): f32 { ${REFUSED} } k(): f32 { return this.m(u32(1)); } }`,
    ],
    [
      'of a subclass',
      `class B { m(x): f32 { ${REFUSED} } }\nclass C extends B { k(): f32 { return this.m(u32(1)); } }`,
    ],
    [
      'of a subclass, through an arrow function',
      `class B { m(x): f32 { ${REFUSED} } }\nclass C extends B { k(): f32 { const g = (): f32 => this.m(u32(1)); return g(); } }`,
    ],
    [
      'of a subclass, through super',
      `class B { m(x): f32 { ${REFUSED} } }\nclass C extends B { k(): f32 { return super.m(u32(1)); } }`,
    ],
    [
      'of a subclass, through an instance',
      `class B { m(x): f32 { ${REFUSED} } }\nclass C extends B { k(): f32 { return new C().m(u32(1)); } }`,
    ],
    [
      'of a subclass two levels below',
      `class B { m(x): f32 { ${REFUSED} } }\nclass D extends B {}\nclass C extends D { k(): f32 { return this.m(u32(1)); } }`,
    ],
    [
      'of a subclass, through another inherited method',
      `class B { m(x): f32 { ${REFUSED} } q(x): f32 { return this.m(x); } }\nclass C extends B { k(): f32 { return this.q(u32(1)); } }`,
    ],
    [
      'of a subclass of a generic instance',
      `class B<T> { v: T; constructor(v: T) { this.v = v; } m(x): f32 { ${REFUSED} } }\nclass C extends B<f32> { k(): f32 { return this.m(u32(1)); } }\nclass E extends B<u32> {}`,
    ],
    [
      'that is static',
      `class B { static m(x): f32 { ${REFUSED} } }\nclass C extends B { static k(): f32 { return this.m(u32(1)); } }`,
    ],
    [
      'and hands a function over',
      `${HANDED}\nclass C extends B { k(): f32 { return this.m((a: f32) => a); } }`,
    ],
    [
      'and hands a function over that reads its object',
      `${HANDED}\nclass C extends B { k(): f32 { return this.m((a: f32) => a + this.v); } }`,
    ],
  ])('%s is refused once in both halves', (_, classes) => {
    bothRefuse(program(classes, '1.'), 'TS8003', REFUSAL);
  });

  it('compiles when nothing asks for the copy', () => {
    const source = program(`class B { m(x): f32 { ${REFUSED} } }\nclass C extends B {}`, '1.');
    expect(valuesAt(source)).toEqual([1, 1, 1]);
  });
});
