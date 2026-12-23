import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../../../core/passes/opt/optimize.js';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { withSharedApi } from '../../program/session.js';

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
  const js = withSharedApi((api) =>
    api.transpileModule(script.replace(/array<[^>]*>/g, 'array'), {
      compilerOptions: { target: ScriptTarget.ES2022 },
    }),
  ).outputText;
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
  '"t" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "f32()" does not say which value it means. Write "const t = u32(3000000000 | 0)" for the u32 value.';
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

const TWICE = 'function twice(x): f32 { let r = 1.; r += x * 2.; return r; }';
const PRODUCT =
  'Type mismatch: cannot * u32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).';
const sharing = (body: string): string =>
  `${APPLY}\n${TWICE}\nclass B { h(): f32 { return 1.; } m(x): f32 { return f32(x) + twice(this.h()); } n(): f32 { ${body} } }\n${NARROWED}`;

describe('a function copy that a dropped body and a live one share', () => {
  it.each([
    ['a direct call', 'return this.m(u32(1));', 4],
    ['a handed arrow function', 'return apply((a: f32) => a + this.m(u32(1)));', 5],
    ['a called arrow function', 'return ((a: f32): f32 => a + this.m(u32(1)))(1.);', 5],
  ])('keeps its refusal for the live one, first asked through %s', (_, body, want) => {
    bothRefuse(program(sharing(body), 'twice(u32(3))'), 'TS8003', PRODUCT);
    const source = program(sharing(body), 'new B().n()');
    expect(typeScriptValue(source)).toBe(want);
    expect(valuesAt(source)).toEqual([want, want, want]);
  });

  it.each([
    ['nothing else', '1.'],
    ['a live call on the declaring class', 'new B().m(u32(3))'],
  ])('is refused for a method that nothing calls in a subclass, beside %s', (_, call) => {
    bothRefuse(
      program(
        `${TWICE}\nclass B { m(x): f32 { return twice(x); } }\nclass C extends B { k(): f32 { return this.m(u32(1)); } }`,
        call,
      ),
      'TS8003',
      PRODUCT,
    );
  });
});

describe('a copy that the declaring class would refuse for another reason, or never asks for', () => {
  it.each([
    [
      'an argument whose type only the subclass gives, in an inherited caller',
      'class B { h(): f32 { return 1.; } m(x): f32 { return x + 1.5; } k(): f32 { return this.m(this.h()); } }\nclass C extends B { h(): u32 { return u32(1); } }',
      'new B().m(1.)',
      2.5,
    ],
    [
      'the same caller, reached from a method of the subclass',
      'class B { h(): f32 { return 1.; } m(x): f32 { return x + 1.5; } q(): f32 { return this.m(this.h()); } }\nclass C extends B { h(): u32 { return u32(1); } k(): f32 { return this.q(); } }',
      'new B().m(1.)',
      2.5,
    ],
    [
      'a member that the subclass types otherwise',
      'class B { h(x: f32): f32 { return x; } m(x): f32 { return this.h(x); } }\nclass C extends B { h(x: u32): u32 { return x; } k(): f32 { return this.m(u32(1)); } }',
      'new B().m(1.)',
      1,
    ],
    [
      'a static member that the subclass types otherwise',
      'class B { static h(): f32 { return 1.; } static m(x): f32 { return x + this.h(); } }\nclass C extends B { static h(): u32 { return u32(1); } static k(): f32 { return this.m(this.h()); } }',
      'B.m(1.)',
      2,
    ],
  ])('%s compiles', (_, classes, call, want) => {
    const source = program(classes, call);
    expect(typeScriptValue(source)).toBe(want);
    expect(valuesAt(source)).toEqual([want, want, want]);
  });

  it('is refused once, with the sentence of the declaring class, when both copies say the same', () => {
    bothRefuse(
      program(
        'class B { m(x): f32 { return x; } }\nclass C extends B { k(): f32 { return this.m(u32(1)); } }',
        '1.',
      ),
      'TS8003',
      'Function "B.m" return type mismatch: declared f32, got u32.',
    );
  });

  it('is said once, with the sentence of the subclass, when the subclass is live', () => {
    bothRefuse(
      program(
        'class B { m(x): f32 { return x; } }\nclass C extends B { k(): f32 { return this.m(u32(1)); } }',
        'new C().k()',
      ),
      'TS8003',
      'Function "C.m" return type mismatch: declared f32, got u32.',
    );
  });
});

describe('an arrow function in an inherited method that is copied for each result type', () => {
  const RESULTS =
    'class B { h(): f32 { return 1.; } r() { const g = (): f32 => 1. + this.h(); const z: f32 = g(); return 2; } a(): f32 { return this.r() * 1.5; } b(): u32 { return u32(1) + this.r(); } }';

  it('is refused in both halves when the subclass is live', () => {
    bothRefuse(program(`${RESULTS}\n${NARROWED}`, 'f32(new C().b())'), 'TS8003', ONLY_THERE);
  });

  it('compiles when nothing uses the subclass', () => {
    const source = program(`${RESULTS}\n${NARROWED}`, 'f32(new B().b()) + new B().a()');
    expect(typeScriptValue(source)).toBe(6);
    expect(valuesAt(source)).toEqual([6, 6, 6]);
  });
});

describe('the refusal that a subclass and its declaring class share', () => {
  const NARROW =
    'class C extends B { h(x: u32): u32 { return x; } k(): f32 { return this.m(u32(1)); } }';
  const PLAIN = 'class D extends B { k(): f32 { return this.m(u32(1)); } }';

  it.each([
    ['after', `${NARROW}\n${PLAIN}`],
    ['before', `${PLAIN}\n${NARROW}`],
  ])('is said %s a subclass that refuses the copy for its own reason', (_, subclasses) => {
    bothRefuse(
      program(
        `class B { h(x: f32): f32 { return x; } m(x): f32 { return this.h(x); } }\n${subclasses}`,
        '1.',
      ),
      'TS8003',
      'Argument 1 of "B.h" type mismatch.',
    );
  });

  it.each([
    ['of the class itself', '', 'k(): f32 { return this.m(u32(1)); }'],
    ['of a subclass', '\nclass C extends B { k(): f32 { return this.m(u32(1)); } }', ''],
  ])('is said when the sentence names the class, for a method %s', (_, below, own) => {
    const halves = bothHalves(
      program(`class B { m(x): f32 { const t: f32 = this; return f32(x); } ${own} }${below}`, '1.'),
    );
    const sentence =
      'typeshade TS8003: Type mismatch: cannot let/const t f32 and B. Types must match.';
    expect(halves.compiler).toEqual([sentence]);
    expect(halves.editor).toContain(sentence);
  });
});

describe('a function that is first lowered while a declaring copy is', () => {
  const FIRST = (z: string): string =>
    `class Q { v: f32 = 0.; ${z} }
class B { h(x): f32 { return f32(x) + fr(); } m(x): f32 { return this.h(x); } }
class C extends B { h(x): u32 { return u32(x); } k(): f32 { return this.m(u32(1)); } }
function fr() { const q = new Q(); return q.z(u32(3)); }`;

  it('keeps its refusal for the caller that is live', () => {
    bothRefuse(
      program(FIRST('z(x): f32 { let r = 1.; r += x * 2.; return r; }'), 'fr()'),
      'TS8003',
      PRODUCT,
    );
  });

  it('is emitted once, under its own name', () => {
    const source = program(
      FIRST(
        'z(x): f32 { let r = 1.; for (let i = 0; i < 3; i++) { r += f32(x) * 2.; } return r; }',
      ),
      'fr() + new Q().z(u32(3))',
    );
    expect(typeScriptValue(source)).toBe(38);
    expect(valuesAt(source)).toEqual([38, 38, 38]);
    const names = bothTake(source).result.module.funcs.map((f) => f.name);
    expect(names.filter((name) => name.startsWith('Q_z'))).toEqual(['Q_z_u32']);
  });

  it.each([
    [
      'in an arrow function inside an arrow function',
      'class B { m(x): f32 { return x; } }\nclass C extends B { k(): f32 { const g = (): f32 => { const q = (): f32 => this.m(u32(1)); return q(); }; return g(); } }',
      'B',
    ],
    [
      'of a generic declaring class',
      'class B<T> { v: T; constructor(v: T) { this.v = v; } m(x): f32 { return x; } }\nclass C extends B<f32> { constructor() { super(1.); } k(): f32 { return this.m(u32(1)); } }',
      'B_f32',
    ],
  ])('is refused for a dead call %s', (_, classes, name) => {
    bothRefuse(
      program(classes, '1.'),
      'TS8003',
      `Function "${name}.m" return type mismatch: declared f32, got u32.`,
    );
  });
});

describe('an inherited body that writes no result type and is refused only in a subclass', () => {
  const PLUS = 'Type mismatch: cannot + u32 and f32';
  const A = (members: string): string =>
    `${APPLY}\nclass A { h(): f32 { return 1.; } m() { return this.h() + 1.; } ${members} }\n` +
    'class C extends A { h(): u32 { return u32(1); } }';
  const refusedLate = (classes: string, use: string): string =>
    program(`${classes}\nfunction z(): f32 { let r = 5.; r += ${use}; return r; }`, 'z()');

  it.each([
    ['a method', A(''), 'new C().m()'],
    ['a getter', A('get g() { return this.h() + 2.; }'), 'new C().g'],
    [
      'a method beside one that is refused in an arrow',
      A(`k(): f32 { return apply((y: f32): f32 => y + this.h()); }`),
      'new C().m()',
    ],
    [
      'a static method',
      'class A { static h(): f32 { return 1.; } static m() { return this.h() + 1.; } }\nclass C extends A { static h(): u32 { return u32(1); } }',
      'C.m()',
    ],
  ])('is refused where a program calls it: %s', (_, classes, use) => {
    const { compiler, editor } = bothHalves(refusedLate(classes, use));
    expect(compiler).toEqual([expect.stringContaining(PLUS)]);
    expect(editor).toEqual(compiler);
  });

  it.each([
    ['another method calls it', A('k(): f32 { return 1. + this.m(); }'), 'new A().k()', 3],
    [
      'a generic method is inferred',
      `class A { h(): f32 { return 1.; } m<T extends f32 | u32>(x: T) { return this.h() + f32(x); } k(): f32 { return 1. + this.m(1.); } }\n${NARROWED.replace('extends B', 'extends A')}`,
      'new A().k()',
      3,
    ],
    ['a field initializer calls it', A('v: f32 = this.m();'), 'new A().v', 2],
    [
      'a field initializer hands an arrow function on',
      A('v: f32 = apply((y: f32): f32 => y + this.h());'),
      'new A().v',
      2,
    ],
    [
      'an initializer of the subclass itself calls it',
      A('').replace('class C extends A {', 'class C extends A { v: f32 = this.m();'),
      'new A().m()',
      2,
    ],
  ])('does not refuse a program that never uses the subclass: %s', (_, classes, call, want) => {
    const source = program(classes, call);
    expect(typeScriptValue(source)).toBe(want);
    expect(valuesAt(source)).toEqual([want, want, want]);
  });

  it('refuses the initializer of a subclass that is used, and the own one of an unused subclass', () => {
    const refusals = (source: string): string[] => {
      const { compiler, editor } = bothHalves(source);
      expect(editor).toEqual(compiler);
      return compiler.map((text) => text.slice(0, 17));
    };
    const inherited = A('v: f32 = apply((y: f32): f32 => y + this.h());');
    expect(refusals(program(inherited, 'new C().v'))).toEqual(['typeshade TS8003:']);
    const calling = A('').replace('class C extends A {', 'class C extends A { v: f32 = this.m();');
    expect(refusals(program(calling, 'new C().v'))).toEqual(['typeshade TS8003:']);
    const own = 'class A { v: f32 = 1.; }\nclass C extends A { w: f32 = 1. + u32(1); }';
    expect(refusals(program(own, 'new A().v'))).toEqual(['typeshade TS8003:']);
  });
});
