import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake, NO_LIBRARY_WARNING } from '../../testing/both-halves.js';

const BASE = `class A {
  t: f32 = 0.;
  constructor(public a: f32) { this.t = this.v(); }
  v(): f32 { return this.a; }
  base(): this { return this; }
}
`;

const reads = (body: string, declared = '', members = ''): string => `"use typeshade";
${declared}
${BASE}class B extends A {
  b: f32 = 5.;
  constructor(a: f32) { super(a); }
  ${members}
  override v(): f32 { ${body} }
}
export function t(x: f32): f32 { return new B(x).t; }`;

const READS_B =
  `This reads "b" of an object while the constructor of "A" runs, before "B" gives "b" a value: ` +
  `JavaScript reads undefined there. Move the call out of "A", to the constructor of "B" after ` +
  `"super(...)", or declare "b" in "A".`;

const ID = 'function id(o: B): B { return o; }';
const NAMESPACE =
  'namespace N { export function f(o: B): f32 { return o.b; } export function id(o: B): B { return o; } }';
const HOLDER = 'class H { constructor(public o: B) {} get(): f32 { return this.o.b; } }';
const F = 'function f(o: B): f32 { return o.b; }';
const ME = 'get me(): B { return this; }';

describe('a field that has no value while a base constructor runs (#3200)', () => {
  it.each([
    ['return N.f(this);', NAMESPACE, ''],
    ['return N.id(this).b;', NAMESPACE, ''],
    ['return new C(this).x;', 'class C { x: f32 = 0.; constructor(o: B) { this.x = o.b; } }', ''],
    ['return new H(this).o.b;', HOLDER, ''],
    ['return new H(this).get();', HOLDER, ''],
    ['return id(this).b;', ID, ''],
    ['return id(this.me).b;', ID, ME],
    ['return this.me.b;', '', ME],
    ['return this.pick().b;', '', 'pick(): B { const q = this; return q; }'],
    ['return super.base().b;', '', ''],
    ['const p = this.a > 0. ? this : this; return p.b;', '', ''],
    ['const p = [this]; return p[0].b;', '', ''],
    ['let s = 0.; const l = [this]; for (const q of l) { s += q.b; } return s;', '', ''],
    ['const p = { ...this }; return p.b;', '', ''],
    ['const p = { ...this }; this.b = 3.; return p.b;', '', ''],
    ['return (this satisfies B).b;', '', ''],
    ['let p: B; p = this; return p.b;', '', ''],
    ['const g = f; return g(this);', F, ''],
    [
      'return ap(this, (o: B): f32 => o.b);',
      'function ap(o: B, h: (o: B) => f32): f32 { return h(o); }',
      '',
    ],
    ['const g = (): B => this; return g().b;', '', ''],
    ['g = this; return g.b;', 'let g: B;', ''],
  ])('may not be read through another form: %s', (body, declared, members) => {
    bothRefuse(reads(body, declared, members), 'TS8035', READS_B);
  });

  it.each([
    ['return N.id(this).a;', NAMESPACE, '', 2],
    ['this.b = 3.; return N.f(this);', NAMESPACE, '', 3],
    ['const h = new H(this); return h.o.a;', HOLDER, '', 2],
    ['if (this.a > 1.) { this.b = 3.; } else { this.b = 4.; } return id(this).b;', ID, '', 3],
    ['if (this.a > 9.) { return 1.; } this.b = 6.; return id(this).b;', ID, '', 6],
    ['for (let i = 0; i < 2; i++) { this.b = 3.; } return id(this).b;', ID, '', 3],
    ['const p = { ...this }; return p.a;', '', '', 2],
    ['const p = [this]; return p[0].a;', '', '', 2],
    [
      'const o = new B2(1.); return f(o);',
      'class B2 { b: f32 = 8.; constructor(a: f32) {} } function f(o: B2): f32 { return o.b; }',
      '',
      8,
    ],
    [
      'return id(this).w(this.s(1.));',
      ID,
      's(q: f32): f32 { this.b = 2.; return q; } w(q: f32): f32 { return q + this.b; }',
      3,
    ],
  ])('may be read where it has a value: %s', (body, declared, members, value) => {
    expect(bothTake(reads(body, declared, members)).result.eval('t', [2])).toBe(value);
  });

  it('is undefined again after "super(...)" where its declaration has no value', () => {
    const source = (init: string): string => `"use typeshade";
${ID}
${BASE}class B extends A {
  b: f32${init};
  c: f32 = 0.;
  constructor(a: f32) { super(a); this.c = id(this).b; this.b = 1.; }
  override v(): f32 { this.b = 3.; return 1.; }
}
export function t(x: f32): f32 { return new B(x).c; }`;
    expect(bothTake(source(' = 5.')).result.eval('t', [2])).toBe(5);
    bothRefuse(
      source(''),
      'TS8035',
      `This reads "b" while "B" is built, after its declaration of "b" set the field to ` +
        `undefined in JavaScript. Give "b" a value in that declaration.`,
    );
  });

  it('is no fault in the initializers of a class below an inherited constructor', () => {
    const source = `"use typeshade";
${BASE}class B extends A { constructor(a: f32) { super(a); } }
class C extends B {
  c: f32 = 4.;
  d: f32 = this.r();
  #p(): f32 { return this.c; }
  r(): f32 { return this.#p(); }
}
export function t(x: f32): f32 { return new C(x).d; }`;
    expect(bothTake(source).result.eval('t', [2])).toBe(4);
  });
});

describe('a class above with no constructor', () => {
  const source = (members: string): string => `"use typeshade";
${ID}
class A { t: f32 = this.v(); v(): f32 { return 1.; } }
class B extends A { ${members} }
export function t(): f32 { return new B().t; }`;

  it('runs its initializers before the derived class has its fields', () => {
    bothRefuse(source('b: f32 = 5.; override v(): f32 { return id(this).b; }'), 'TS8035', READS_B);
    const isSet = source('b: f32 = 5.; override v(): f32 { this.b = 3.; return id(this).b; }');
    expect(bothTake(isSet).result.eval('t', [])).toBe(3);
  });

  it('gives a derived class its private members before its own initializers', () => {
    const own = source(
      'k: f32 = this.g(); g(): f32 { return this.#q(); } #q(): f32 { return 9.; }',
    );
    expect(bothTake(own.replace('.t; }', '.k; }')).result.eval('t', [])).toBe(9);
  });

  it('is read through a class that only a further class builds', () => {
    bothRefuse(
      `"use typeshade";
class A { b: f32; constructor(x: f32) { this.b = x; } g(): f32 { return this.b; } }
class D extends A {
  override b: f32;
  k: f32 = 0.;
  constructor(x: f32) { super(x); this.k = this.g(); this.b = 4.; }
}
class E extends D { constructor(x: f32) { super(x); } }
export function t(x: f32): f32 { return new E(x).k; }`,
      'TS8035',
      `This reads "b" while "D" is built, after its declaration of "b" set the field to ` +
        `undefined in JavaScript. Give "b" a value in that declaration.`,
    );
  });
});

describe('two functions that call each other', () => {
  it('give the object back as one that has no value yet', () => {
    const cycle = `function ev(n: i32, o: B): B { if (n > 0) { const r = od(n - 1, o); return r; } return o; }
function od(n: i32, o: B): B { const r = ev(n, o); return r; }`;
    bothRefuse(
      reads('const z = ev(1, this).a; const q = od(0, this).b; return q + z;', cycle),
      'TS8035',
      READS_B,
    );
  });
});

describe('a private member of the derived class (#3196)', () => {
  it.each([
    ['return this.#q();', '#q(): f32 { return 9.; }'],
    ['return this.#q;', 'get #q(): f32 { return 9.; }'],
  ])('may not be reached while a base constructor runs: %s', (body, member) => {
    bothRefuse(
      reads(body, '', member),
      'TS8035',
      `This reaches "#q" of an object while the constructor of "A" runs, before "B" gives the ` +
        `object its private members: JavaScript throws a TypeError there. Move the call out of ` +
        `"A", to the constructor of "B" after "super(...)".`,
    );
  });

  it('may be reached on another object, and in the class that declares it', () => {
    const other = `"use typeshade";
class A { t: f32 = 0.; constructor(public a: f32) { this.t = this.v(); } v(): f32 { return this.#q(); } #q(): f32 { return 3.; } }
class B extends A { override v(): f32 { return super.v() * 2.; } }
export function t(x: f32): f32 { return new B(x).t; }`;
    expect(bothTake(other).result.eval('t', [2])).toBe(6);
  });
});

describe('a construction that never ends (#3196)', () => {
  const recursions = [
    ['return this.v() + 1.;', ''],
    ['return new B(this.a + 1.).t;', ''],
    [
      'return this.me().w(this.s(1.));',
      'me(): B { return this.me(); } s(q: f32): f32 { this.a = q; return q; } w(q: f32): f32 { return q; }',
    ],
    ['return this.n((): f32 => this.v());', 'n(h: () => f32): f32 { return h(); }'],
  ] as const;
  it.each(recursions)(
    'compiles, and throws when it runs, as in JavaScript: %s',
    (body, members) => {
      const { result } = bothTake(reads(body, '', members), {
        allowedWarnings: [NO_LIBRARY_WARNING],
      });
      expect(() => result.eval('t', [2])).toThrow(/call stack/);
    },
  );
});
