import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../testing/both-halves.js';
import { takesAsTypeScript } from '../../testing/typescript-value.js';

const mixin = (name: string, body: string): string =>
  `function ${name}<T extends Ctor<A>>(Base: T) { return class extends Base { ${body} }; }`;

const program = (classes: readonly string[], value: string): string =>
  `"use typeshade";
type Ctor<T> = new (...args: any[]) => T;
${classes.join('\n')}
export function t(x: f32): f32 { ${value.includes('return') ? value : `return ${value};`} }`;

const A = 'class A { v(): f32 { return 1.; } }';
const TEN = mixin('M', 'v(): f32 { return 10.; }');
const ADDS = mixin('M', 'v(): f32 { return super.v() * 2. + 10.; }');
const OUTER = mixin('N', 'v(): f32 { return super.v() * 3. + 5.; }');
const over = (name: string, base: string, adds: string): string =>
  `class ${name} extends ${base} { v(): f32 { return super.v() + ${adds}; } }`;

describe('super names the next class outwards that has the member (#3239)', () => {
  it.each([
    ['a class over a mixin', [A, TEN, over('D', 'M(A)', '100.')], 'new D().v()', 110],
    ['a mixin that calls super', [A, ADDS, over('D', 'M(A)', '100.')], 'new D().v()', 112],
    [
      'an outer mixin over an inner one',
      [A, ADDS, OUTER, 'class D extends N(M(A)) {}'],
      'new D().v()',
      41,
    ],
    ['a class over two mixins', [A, ADDS, OUTER, over('D', 'N(M(A))', '100.')], 'new D().v()', 141],
    [
      'one mixin under two classes',
      [A, ADDS, over('C', 'M(A)', '1.'), over('D', 'M(A)', '100.')],
      'new C().v() * 1000. + new D().v()',
      13112,
    ],
    [
      'one mixin at two places of a chain',
      [A, ADDS, over('C', 'M(A)', '1.'), over('D', 'M(C)', '100.')],
      'new C().v() * 1000. + new D().v()',
      13136,
    ],
    [
      'a member that the class does not declare again',
      [A, TEN, 'class D extends M(A) { u(): f32 { return super.v() + 100.; } }'],
      'new D().u()',
      110,
    ],
  ] as const)('%s', (_, classes, value, want) => {
    takesAsTypeScript(program(classes, value), 't', [2], want);
  });
});

const B = 'class A { b: f32 = 1.; v(): f32 { return 1.; } }';
const TEN_OVER = mixin('M', 'override v(): f32 { return 10.; }');

describe('super reaches each kind of member of a mixin', () => {
  it.each([
    [
      'a getter',
      'class A { b: f32 = 3.; get g(): f32 { return this.b; } }',
      'override get g(): f32 { return super.g + 10.; }',
      'override get g(): f32 { return super.g + 100.; }',
      'new D().g',
      113,
    ],
    [
      'a getter that only the mixin has',
      'class A { b: f32 = 3.; }',
      'get g(): f32 { return this.b + 10.; }',
      'override get g(): f32 { return super.g + 100.; }',
      'new D().g',
      113,
    ],
    [
      'a setter',
      'class A { b: f32 = 3.; set g(q: f32) { this.b = q; } }',
      'override set g(q: f32) { super.g = q * 2.; }',
      'override set g(q: f32) { super.g = q + 100.; }',
      'const d = new D(); d.g = x; return d.b;',
      204,
    ],
    [
      'both halves, under "+="',
      'class A { b: f32 = 3.; get g(): f32 { return this.b; } set g(q: f32) { this.b = q; } }',
      'override get g(): f32 { return super.g + 1.; } override set g(q: f32) { super.g = q * 2.; }',
      'override get g(): f32 { return super.g; } override set g(q: f32) { super.g += q + 100.; }',
      'const d = new D(); d.g = x; return d.b;',
      212,
    ],
    [
      'a static function',
      'class A { b: f32 = 1.; static s(): f32 { return 1.; } }',
      'static s(): f32 { return 10.; }',
      'static override s(): f32 { return super.s() + 100.; }',
      'D.s()',
      110,
    ],
    [
      'a method in a constructor',
      'class A { b: f32; constructor(q: f32) { this.b = q; } v(): f32 { return 1.; } }',
      'override v(): f32 { return 10.; }',
      'c: f32; constructor(q: f32) { super(q); this.c = super.v(); } override v(): f32 { return 0.; }',
      'new D(x).c',
      10,
    ],
    [
      'a protected method',
      'class A { protected w(): f32 { return 1.; } }',
      'protected override w(): f32 { return super.w() + 10.; }',
      'protected override w(): f32 { return 0.; } u(): f32 { return super.w() + this.w(); }',
      'new D().u()',
      11,
    ],
    [
      'a method with a type parameter',
      B,
      'w<U extends f32>(u: U): f32 { return u + 10.; }',
      'override w<U extends f32>(u: U): f32 { return super.w(u) + 100.; }',
      'new D().w(x)',
      112,
    ],
    [
      'a method that takes a function',
      B,
      'w(f: (q: f32) => f32): f32 { return f(2.) + 10.; }',
      'override w(f: (q: f32) => f32): f32 { return super.w(f) + 100.; }',
      'new D().w((q) => q * 3.)',
      116,
    ],
    [
      'a method with a private field',
      B,
      '#k: f32 = 4.; override v(): f32 { return this.#k; }',
      'override v(): f32 { return super.v() + 100.; }',
      'new D().v()',
      104,
    ],
  ] as const)('%s', (_, base, mixed, own, value, want) => {
    const source = program([base, mixin('M', mixed), `class D extends M(A) { ${own} }`], value);
    takesAsTypeScript(source, 't', [2], want);
  });

  it('a mixin over nothing', () => {
    const over = 'function M() { return class { b: f32 = 1.; v(): f32 { return 10.; } }; }';
    const own = 'class D extends M() { override v(): f32 { return super.v() + 100.; } }';
    takesAsTypeScript(program([over, own], 'new D().v()'), 't', [2], 110);
  });
});

describe('what the method of the mixin does is seen', () => {
  it.each([
    [
      'it writes a field',
      'override v(): f32 { this.b = 7.; return 10.; }',
      'override v(): f32 { return this.b + super.v() + this.b * 100.; }',
      711,
    ],
    [
      'it clears a field that a test showed present',
      'o: f32 | undefined = 1.; override v(): f32 { this.o = undefined; return 10.; }',
      'override v(): f32 { if (this.o !== undefined) { const r = super.v(); return r + (this.o ?? 50.); } return 0.; }',
      60,
    ],
    [
      'it calls a method that the class overrides',
      'override v(): f32 { return 10. + this.w(); } w(): f32 { return 2.; }',
      'override v(): f32 { return super.v() + 100.; } override w(): f32 { return super.w() * 3.; }',
      116,
    ],
  ] as const)('%s', (_, mixed, own, want) => {
    const source = program(
      [B, mixin('M', mixed), `class D extends M(A) { ${own} }`],
      'new D().v()',
    );
    takesAsTypeScript(source, 't', [2], want);
  });

  const EARLY =
    'class A { t: f32; constructor(q: f32) { this.t = this.v() + q; } v(): f32 { return 1.; } }';

  it('a base constructor that reaches it runs the override of the class', () => {
    const own = 'class D extends M(A) { override v(): f32 { return super.v() + 1.; } }';
    takesAsTypeScript(program([EARLY, TEN_OVER, own], 'new D(x).t'), 't', [2], 13);
  });

  it('one mixin at two places of a chain keeps both in the constructor', () => {
    const adds = mixin('M', 'override v(): f32 { return super.v() * 2.; }');
    const own = 'class D extends M(C) { constructor(q: f32) { super(q); } }';
    const source = program([EARLY, adds, 'class C extends M(A) {}', own], 'new D(x).t');
    takesAsTypeScript(source, 't', [2], 6);
  });

  it('refuses a read of a field that the base constructor reaches too early', () => {
    const reads = mixin('M', 'c: f32 = 4.; override v(): f32 { return this.c; }');
    const own = 'class D extends M(A) { override v(): f32 { return super.v() + 1.; } }';
    const halves = bothRefuse(
      program([EARLY, reads, own], 'new D(x).t'),
      'TS8035',
      '"M(…).v" reads "this.c" while the constructor of "A" runs, before "D" gives "c" a value: ' +
        'JavaScript reads undefined there. Move the call out of "A", to the constructor of "D" ' +
        'after "super(...)", or declare "c" in "A".',
    );
    expect(halves.compiler).toHaveLength(1);
  });

  const P = 'class P { a: f32 = 1.; }';
  const PUTS = 'class A { p: P = new P(); v(): void { this.p = new P(); } }';
  const replaced = (place: string): string =>
    `"k" names "${place}", and this statement puts another object there while "k" is still used. ` +
    'That is not supported yet (change 0142, stage 2). Read what you need from "k" before this ' +
    'statement.';
  const EMPTY = 'class A { p: P = new P(); v(): void {} }';
  const ADDS_FIELD = mixin('M', 'm: f32 = 1.;');
  const MIXED_PUTS = mixin('M', 'override v(): void { this.p = new P(); }');
  const user = (base: string, call: string): string =>
    `class D extends ${base} { ${call === 'super' ? 'override v(): void {} ' : ''}` +
    `u(): f32 { const k = this.p; k.a = 5.; ${call}.v(); return k.a * 10. + this.p.a; } }`;

  it.each([
    ['a method of the mixin, by super', [EMPTY, MIXED_PUTS, user('M(A)', 'super')]],
    ['a method of the mixin, by this', [EMPTY, MIXED_PUTS, user('M(A)', 'this')]],
    ['the base under a named mixin', [PUTS, ADDS_FIELD, 'const X = M(A);', user('X', 'super')]],
    ['the same, by this', [PUTS, ADDS_FIELD, 'const X = M(A);', user('X', 'this')]],
    [
      'the base, with another class of its name',
      [PUTS, 'namespace N { export class A { z: f32 = 1.; } }', ADDS_FIELD, user('M(A)', 'super')],
    ],
    [
      'the base, under a static of the same name',
      [PUTS, mixin('M', 'static v(): f32 { return 1.; }'), user('M(A)', 'super')],
    ],
    [
      'the base, under both',
      [
        PUTS,
        'namespace N { export class A { z: f32 = 1.; } }',
        mixin('M', 'static v(): f32 { return 1.; }'),
        user('M(A)', 'super'),
      ],
    ],
    [
      'a field that holds a function, over a static of the base',
      [
        'class A { p: P = new P(); static v(): void {} }',
        'class D extends A { v = (): void => { this.p = new P(); }; u(): f32 ' +
          '{ const k = this.p; k.a = 5.; this.v(); return k.a * 10. + this.p.a; } }',
      ],
    ],
    [
      'a field of the mixin that holds a function, over a static of the base',
      [
        'class A { p: P = new P(); static v(): void {} }',
        mixin('M', 'v = (): void => { this.p = new P(); };'),
        user('M(A)', 'this'),
      ],
    ],
  ] as const)('refuses a name of an object that a call replaces: %s', (_, classes) => {
    bothRefuse(program([P, ...classes], 'new D().u()'), 'TS8099', replaced('this.p'));
  });

  it('refuses it where a mixin of another class has a method of that name', () => {
    const over =
      'function M<T extends Ctor<Z>>(Base: T) { return class extends Base { v(): void { this.b = 2.; } }; }';
    const puts =
      'class D { p: P = new P(); v = (): void => { this.p = new P(); }; u(): f32 ' +
      '{ const k = this.p; k.a = 5.; this.v(); return k.a * 10. + this.p.a; } }';
    const named = 'namespace N { export class D { z: f32 = 1.; } }';
    const classes = [P, 'class Z { b: f32 = 1.; }', over, 'class E extends M(Z) {}', named, puts];
    bothRefuse(program(classes, 'new D().u()'), 'TS8099', replaced('this.p'));
  });

  it('refuses it where super names a static that holds a function', () => {
    const classes = [
      P,
      'class S { static p: P = { a: 1. }; }',
      'class A { b: f32 = 1.; static v(): void {} }',
      'class C extends A { static v = (): void => { S.p = new P(); }; }',
      'class D extends C { static u(): f32 { const k = S.p; k.a = 5.; super.v(); return k.a * 10. + S.p.a; } }',
    ];
    bothRefuse(program(classes, 'D.u()'), 'TS8099', replaced('S.p'));
  });

  it('a mixin of another class does not count', () => {
    const base = 'class A { p: P = new P(); b: f32 = 1.; v(): void { this.b = 2.; } }';
    const uses = mixin(
      'U',
      'u(): f32 { const k = this.p; k.a = 5.; this.v(); return k.a * 10. + this.p.a; }',
    );
    const classes = [
      P,
      base,
      uses,
      MIXED_PUTS,
      'class D extends U(A) {}',
      'class E extends M(A) {}',
    ];
    takesAsTypeScript(program(classes, 'new D().u()'), 't', [2], 55);
  });
});

describe('a super that names nothing it can reach is refused', () => {
  const REPLACED = (member: string): string =>
    `"super.${member}" names the static "${member}" of the mixin "M(…)", and a declaration over ` +
    `the mixin replaces it. A shader keeps one static of a name here, so there is no value of the ` +
    `mixin to reach. Rename one of them.`;

  it.each([
    [
      'a static field',
      'static readonly k: f32 = 10.;',
      'static readonly k: f32 = 100.; static u(): f32 { return super.k; }',
      REPLACED('k'),
    ],
    [
      'a static that holds an arrow function',
      'static j = (): f32 => 10.;',
      'static j = (): f32 => 100.; static u(): f32 { return super.j(); }',
      REPLACED('j'),
    ],
    [
      'a setter that a getter of the mixin hides',
      'override get g(): f32 { return 1.; }',
      'w(): void { super.g = 1.; } static u(): f32 { return 1.; }',
      '"super.g" has a getter and no setter above this class, so it cannot be assigned.',
    ],
  ] as const)('%s', (_, mixed, own, sentence) => {
    const base =
      'class A { b: f32 = 1.; static readonly k: f32 = 1.; get g(): f32 { return 1.; } set g(q: f32) { this.b = q; } }';
    const source = program([base, mixin('M', mixed), `class D extends M(A) { ${own} }`], 'D.u()');
    bothRefuse(source, 'TS8035', sentence);
  });

  it('two functions that would have one name', () => {
    const named = 'class D_M extends A { override v(): f32 { return 50.; } }';
    const adds = mixin('M', 'override v(): f32 { return super.v() + 10.; }');
    const own = 'class D extends M(D_M) { override v(): f32 { return super.v() + 100.; } }';
    bothRefuse(
      program([B, adds, named, own], 'new D().v()'),
      'TS8035',
      '"D_M.v", which a "super" names, and "M(…).v" would both be the function ' +
        '"D_super_D_M_v". Rename one of them.',
    );
  });
});
