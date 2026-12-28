import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../core/oracle.js';
import { bothHalves, bothRefuse } from '../../testing/both-halves.js';
import { takesAsTypeScript } from '../../testing/typescript-value.js';

const mixin = (name: string, body: string): string =>
  `function ${name}<T extends Ctor<A>>(Base: T) { return class extends Base { ${body} }; }`;

const program = (classes: readonly string[], value: string): string =>
  `"use typeshade";
type Ctor<T> = new (...args: any[]) => T;
${classes.join('\n')}
export function t(x: f32): f32 { ${value.includes('return') ? value : `return ${value};`} }`;

const adds = (k: number, override = ''): string => `${override} f = (q: f32): f32 => q + ${k}.;`;
const A = 'class A { b: f32 = 0.; v(): f32 { return 1.; } }';
const USES = 'm: f32 = this.f(1.);';

describe('a field that holds a function, before the class gives it (#3237)', () => {
  const unready = (by: string, own: string): string =>
    `"${by}" calls "this.f" while the object is built, before "${own}" gives the field "f" its ` +
    `function. Write "f" as a method, "f(…) { … }".`;
  const over = `class D extends M(A) { ${adds(2, 'override')} }`;
  it.each([
    ['an initializer of the mixin', [A, mixin('M', adds(1) + USES), over], 'M(…)', 'D'],
    [
      'a method that the initializer calls',
      [A, mixin('M', `${adds(1)} m: f32 = this.u(); u(): f32 { return this.f(1.); }`), over],
      'M(…)',
      'D',
    ],
    [
      'a field of the base',
      [`class A { b: f32 = 0.; ${adds(1)} }`, mixin('M', USES), over],
      'M(…)',
      'D',
    ],
    [
      'an outer mixin',
      [A, mixin('M', adds(1) + USES), mixin('N', adds(2)), 'class D extends N(M(A)) {}'],
      'M(…)',
      'N(…)',
    ],
    [
      'an earlier field of the class itself',
      [
        `class A { ${adds(1)} }`,
        `class D extends A { m: f32 = this.u(); ${adds(2, 'override')} u(): f32 { return this.f(1.); } }`,
      ],
      'D',
      'D',
    ],
  ] as const)('is refused: %s', (_, classes, by, own) => {
    bothRefuse(program(classes, 'new D().m'), 'TS8035', unready(by, own));
  });

  it('is taken where the sentence is followed: the functions are methods', () => {
    const method = (k: number, override = ''): string =>
      `${override} f(q: f32): f32 { return q + ${k}.; }`;
    const classes = [
      A,
      mixin('M', method(1) + USES),
      `class D extends M(A) { ${method(2, 'override')} }`,
    ];
    takesAsTypeScript(program(classes, 'new D().m'), 't', [2], 3);
  });

  it.each([
    ['the class gives no other', [A, mixin('M', adds(1) + USES), 'class D extends M(A) {}'], 2],
    [
      'the class reads it below',
      [A, mixin('M', adds(1)), `class D extends M(A) { ${adds(2, 'override')} ${USES} }`],
      3,
    ],
    [
      'the mixin reads it after the construction',
      [A, mixin('M', `${adds(1)} m: f32 = 4.; u(): f32 { return this.f(1.); }`), over],
      4,
    ],
  ] as const)('is taken where %s', (_, classes, want) => {
    takesAsTypeScript(program(classes, 'new D().m'), 't', [2], want);
  });
});

describe('a field that a mixin initializer sets and the class declares again (#3237)', () => {
  const over = (own: string, write = 'this.d = 9.;'): readonly string[] => [
    A,
    mixin('M', 'm: f32 = this.v();'),
    `class D extends M(A) { ${own} override v(): f32 { ${write} return 1.; } }`,
  ];
  const lost =
    `The object gets a value for "d" while "M(…)" is built, and the declaration of "d" in "D" then ` +
    `sets it to undefined in JavaScript. Give "d" a value in that declaration, or set it after ` +
    `"super(...)" in the constructor of "D".`;
  it.each([
    ['always', 'this.d = 9.;'],
    ['on one path', 'if (this.b < 1.) { this.d = 9.; }'],
  ] as const)('is refused where the method sets it %s', (_, write) => {
    bothRefuse(program(over('d!: f32;', write), 'new D().d'), 'TS8035', lost);
  });

  it('is refused where the field is optional', () => {
    bothRefuse(program(over('d?: f32;'), 'const n = new D(); return n.d ?? 3.;'), 'TS8035', lost);
  });

  it('is taken where an optional field gets no value', () => {
    const classes = [
      'abstract class A { b: f32 = 0.; abstract d?: f32; }',
      'class D extends A { d?: f32; z: f32 = 2.; }',
    ];
    takesAsTypeScript(
      program(classes, 'const n = new D(); return n.z + (n.d ?? 7.);'),
      't',
      [2],
      9,
    );
  });

  it('is taken where the copy of the base leaves an optional field without a value', () => {
    const classes = [
      'abstract class A { b: f32 = 0.; abstract d?: f32; constructor() { this.b = 2.; } }',
      mixin('M', 'e: f32 = 1.;'),
      'class D extends M(A) { d?: f32; constructor() { super(); } }',
    ];
    const { compiler } = bothHalves(program(classes, 'new D().e'));
    expect(compiler).toEqual([]);
  });

  it.each([
    ['its declaration', 'd: f32 = 4.;', 4],
    ['the constructor', 'd: f32; constructor() { super(); this.d = 3.; }', 3],
  ] as const)('is taken where %s gives it a value', (_, own, want) => {
    takesAsTypeScript(program(over(own), 'new D().d'), 't', [2], want);
  });
});

describe('a variable that keeps an object under construction (#3237)', () => {
  const G = 'let g: A = { a: 0., b: 0. };';
  const cls = (body: string): string =>
    `class A { a: f32 = 0.; b: f32 = 0.; constructor() { ${body} } keep(): void { g = this; } }`;
  const stale =
    `This reads "b" through "g", which was given the object while the constructor of "A" ran, before ` +
    `it set "b". Give "g" the object after its construction.`;
  const read = (field: string): string => `const n = new A(); return g.${field} + n.a;`;
  it.each([
    ['itself', 'g = this; this.b = 5.;'],
    ['through a method', 'this.keep(); this.b = 5.;'],
    ['on one path', 'if (this.a < 1.) { g = this; } this.b += 5.;'],
  ] as const)('is refused where the constructor changes a field after it: %s', (_, body) => {
    bothRefuse(program([G, cls(body)], read('b')), 'TS8035', stale);
  });

  it.each([
    [
      'a variable of the base type',
      [
        G,
        'class A { a: f32 = 0.; b: f32 = 0.; }',
        'class D extends A { constructor() { super(); g = this; this.b = 5.; } }',
      ],
      'const n = new D(); return g.b + n.a;',
      '"g"',
      'D',
    ],
    [
      'an array',
      [
        'let g: array<A, 1> = [{ a: 0., b: 0. }];',
        'class A { a: f32 = 0.; b: f32 = 0.; constructor() { g = [this]; this.b = 5.; } }',
      ],
      'const n = new A(); return g[0].b + n.a;',
      '"g"',
      'A',
    ],
  ] as const)('is refused where %s holds it', (_, classes, value, name, own) => {
    bothRefuse(
      program(classes, value),
      'TS8035',
      stale.replace('"g"', name).replace('"A"', `"${own}"`),
    );
  });

  const child = (order: string): readonly string[] => [
    'class C { p: A; constructor(p: A) { this.p = p; } }',
    'class A { b: f32 = 0.; }',
    `class D extends A { c: C | undefined = undefined; constructor() { super(); ${order} } }`,
  ];
  const parent = 'const n = new D(); if (n.c === undefined) { return 0.; } return n.c.p.b;';

  it('is refused where a child of the object holds it', () => {
    bothRefuse(
      program(child('this.c = new C(this); this.b = 5.;'), parent),
      'TS8035',
      `This reads "b" of an object that one of its own fields kept while the constructor of "D" ` +
        `ran, before it set "b". Set "b" before the field is given the object.`,
    );
  });

  it('is refused where the constructor of the base keeps the object in its own field', () => {
    const classes = [
      'class Z { b: f32 = 0.; }',
      'class A extends Z { o: Z; constructor() { super(); this.o = this; } }',
      'class D extends A { constructor() { super(); this.b = 5.; } }',
    ];
    bothRefuse(
      program(classes, 'new D().o.b'),
      'TS8035',
      `This reads "b" of an object that one of its own fields kept while the constructor of "D" ` +
        `ran, before it set "b". Set "b" before the field is given the object.`,
    );
  });

  it('is taken where the child is given last', () => {
    takesAsTypeScript(program(child('this.b = 5.; this.c = new C(this);'), parent), 't', [2], 5);
  });

  it.each([
    ['the field was set before', 'this.b = 5.; this.keep();', 'b', 5],
    ['another field is read', 'this.keep(); this.a = 5.;', 'b', 5],
  ] as const)('is taken where %s', (_, body, field, want) => {
    takesAsTypeScript(
      program([G, cls(body)], `const n = new A(); return g.${field} + 5. * f32(n.b < 1.);`),
      't',
      [2],
      want,
    );
  });
});

describe('a constructor of a mixin under another constructor (#3237)', () => {
  const two = (over: string): string =>
    `"D" is built through the constructor of "${over}" and through one over it. Two constructors in ` +
    `one class and its mixins are not supported yet. Give the fields of "${over}" their values ` +
    `where they are declared, and remove its constructor.`;
  const own = 'class D extends M(A) { d: f32; constructor() { super(); this.d = 1.; } }';
  const SETS = 'm: f32 = 1.; constructor() { super(); this.m = 7.; }';
  const refusedBeside2545 = (source: string, code: string, sentence: string): void => {
    const { compiler, editor } = bothHalves(source);
    expect(compiler).toEqual([`typeshade ${code}: ${sentence}`]);
    expect(editor).toContain(`typeshade ${code}: ${sentence}`);
    expect(editor.some((line) => line.startsWith('typescript 2545: '))).toBe(true);
  };

  it.each([
    ['the class has one', [A, mixin('M', SETS), own]],
    [
      'an outer mixin has one',
      [A, mixin('M', SETS), mixin('N', 'n: f32 = 1.; constructor() { super(); this.n = 3.; }')],
    ],
    ['it gives super another argument', [A, mixin('M', 'constructor(q: f32) { super(3.); }'), own]],
    ['it gives a default', [A, mixin('M', 'constructor(q: f32 = 2.) { super(q); }'), own]],
    [
      'it drops an argument',
      [
        'class A { b: f32; constructor(b: f32 = 1.) { this.b = b; } }',
        mixin('M', 'constructor() { super(); }'),
        own.replace('super()', 'super(5.)'),
      ],
    ],
  ] as const)('is refused where %s', (what, classes) => {
    const last = what === 'an outer mixin has one' ? ['class D extends N(M(A)) {}'] : [];
    refusedBeside2545(program([...classes, ...last], 'new D().b'), 'TS8099', two('M(…)'));
  });

  it.each([
    ['the class has none', [A, mixin('M', SETS), 'class D extends M(A) {}'], 7],
    [
      'it writes an overload',
      [
        A,
        mixin('M', SETS.replace('constructor', 'constructor(); constructor')),
        'class D extends M(A) {}',
      ],
      7,
    ],
    ['it only calls super', [A, mixin('M', 'm: f32 = 4.; constructor() { super(); }'), own], 4],
  ] as const)('is taken by the compiler where %s', (_, classes, want) => {
    const { result, compiler } = bothHalves(program(classes, 'new D().m'));
    expect(compiler).toEqual([]);
    const fns = compileModule(result.module!, { precision: 'f32' }).fns;
    expect((fns['t'] as (x: number) => number)(2)).toBe(want);
  });

  it('is refused where it calls a function that the class gives later', () => {
    const early = mixin('M', `${adds(1)} m: f32; constructor() { super(); this.m = this.f(1.); }`);
    refusedBeside2545(
      program([A, early, `class D extends M(A) { ${adds(2, 'override')} }`], 'new D().m'),
      'TS8035',
      `"M(…)" calls "this.f" while the object is built, before "D" gives the field "f" its ` +
        `function. Write "f" as a method, "f(…) { … }".`,
    );
  });
});
