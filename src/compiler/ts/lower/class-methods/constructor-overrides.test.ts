import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const BASE = `"use typeshade";
class A {
  t: f32;
  constructor(public a: f32) { this.t = this.v(); }
  v(): f32 { return this.a; }
}
`;
const at2 = (source: string): unknown => bothTake(source).result.eval('t', [2]);
const madeB = `export function t(x: f32): f32 { return new B(x).t; }`;
const above = (members: string): string =>
  `class B extends A { constructor(a: f32) { super(a); } ${members} }\n`;
const early = (reader: string, field: string, base = 'A', own = 'B'): string =>
  `"${reader}" reads "this.${field}" while the constructor of "${base}" runs, before "${own}" ` +
  `gives "${field}" a value: JavaScript reads undefined there. Move the call out of "${base}", ` +
  `to the constructor of "${own}" after "super(...)", or declare "${field}" in "${base}".`;

describe('a method that a base constructor calls', () => {
  it('is the override of the class that "new" names', () => {
    const source = `${BASE}class B extends A {
  constructor(a: f32, public b: f32) { super(a); }
  override v(): f32 { return this.a * 3.; }
}
function g(s: A): f32 { return s.v() + s.t; }
export function useB(x: f32): f32 { return g(new B(x, 1.)); }
export function useA(x: f32): f32 { return g(new A(x)); }
export function onlyB(x: f32): f32 { const b = new B(x, 1.); return b.t; }
`;
    const { result } = bothTake(source);
    expect(result.eval('useB', [2])).toBe(12);
    expect(result.eval('useA', [2])).toBe(4);
    expect(result.eval('onlyB', [2])).toBe(6);
    expect(result.wgsl).toContain('B_super_A_new');
  });

  const forms: readonly [string, string, number][] = [
    [
      'over three levels, with the override at the lowest',
      `${BASE}class B extends A { constructor(a: f32) { super(a); } }
class C extends B { constructor(a: f32) { super(a + 1.); } override v(): f32 { return this.a * 3.; } }
export function t(x: f32): f32 { return new C(x).t + new B(x).t * 10.; }`,
      29,
    ],
    [
      'over a class in the middle that declares no constructor',
      `${BASE}class B extends A { k: f32 = 2.; }
class C extends B { constructor(a: f32) { super(a + 1.); } override v(): f32 { return this.a * 3.; } }
export function t(x: f32): f32 { const c = new C(x); return c.t + c.k; }`,
      11,
    ],
    [
      'through a getter',
      `"use typeshade";
class A { t: f32; constructor(public a: f32) { this.t = this.v; } get v(): f32 { return this.a; } }
${above('override get v(): f32 { return this.a * 3.; }')}${madeB}`,
      6,
    ],
    [
      'through a setter',
      `"use typeshade";
class A { t: f32 = 0.; constructor(public a: f32) { this.v = a; } set v(q: f32) { this.t = q; } }
${above('override set v(q: f32) { this.t = q * 3.; }')}${madeB}`,
      6,
    ],
    [
      'from the initializer of a field',
      `"use typeshade";
class A { a: f32 = 4.; t: f32 = this.v(); constructor(q: f32) { this.a = q; } v(): f32 { return this.a; } }
${above('override v(): f32 { return this.a * 3.; }')}${madeB}`,
      12,
    ],
    [
      'with "super.v()" in the override',
      `${BASE}${above('override v(): f32 { return super.v() * 3. + 1.; }')}${madeB}`,
      7,
    ],
    [
      'in a generic class',
      `"use typeshade";
class A<T> { t: T; constructor(public a: T) { this.t = this.v(); } v(): T { return this.a; } }
class B extends A<f32> { constructor(a: f32) { super(a); } override v(): f32 { return this.a * 3.; } }
${madeB}`,
      6,
    ],
    [
      'over a mixin',
      `${BASE}type Ctor<T> = new (...args: any[]) => T;
function M<C extends Ctor<A>>(Base: C) { return class extends Base { v(): f32 { return this.a * 3.; } }; }
class B extends M(A) { constructor(a: f32) { super(a + 1.); } }
${madeB}`,
      9,
    ],
    [
      'through another method of the base',
      `"use typeshade";
class A {
  t: f32;
  constructor(public a: f32) { this.t = this.w(); }
  w(): f32 { return this.v() + 1.; }
  v(): f32 { return this.a; }
}
${above('override v(): f32 { return this.a * 3.; }')}${madeB}`,
      7,
    ],
    [
      'through a function that takes the object',
      `"use typeshade";
class A { t: f32; constructor(public a: f32) { this.t = g(this); } v(): f32 { return this.a; } }
function g(s: A): f32 { return s.v(); }
${above('override v(): f32 { return this.a * 3.; }')}${madeB}`,
      6,
    ],
    [
      'through another name of the object',
      `"use typeshade";
class A { t: f32; constructor(public a: f32) { const s = this; this.t = s.v(); } v(): f32 { return this.a; } }
${above('override v(): f32 { return this.a * 3.; }')}${madeB}`,
      6,
    ],
    [
      'on the object that a method gives back',
      `"use typeshade";
class A {
  t: f32 = 0.;
  constructor(public a: f32) { this.set(a).put(); }
  set(q: f32): this { this.a = q + 1.; return this; }
  put(): void { this.t = this.v(); }
  v(): f32 { return this.a; }
}
${above('override v(): f32 { return this.a * 3.; }')}${madeB}`,
      9,
    ],
    [
      'and writes the object',
      `"use typeshade";
class A { t: f32 = 0.; constructor(public a: f32) { this.init(); } init(): void { this.t = this.a; } }
${above('override init(): void { super.init(); this.t = this.t * 3.; }')}${madeB}`,
      6,
    ],
    [
      'beside "super.w()" in the constructor',
      `"use typeshade";
class Z { w(): f32 { return 5.; } }
class A extends Z {
  t: f32;
  constructor(public a: f32) { super(); this.t = super.w() + this.v(); }
  override w(): f32 { return 7.; }
  v(): f32 { return this.a; }
}
${above('override v(): f32 { return this.a * 3. + this.w(); }')}${madeB}`,
      18,
    ],
    [
      'beside an early return',
      `"use typeshade";
class A {
  t: f32 = 1.;
  constructor(public a: f32) { if (a > 1.) { this.t = this.v(); return; } this.t = 7.; }
  v(): f32 { return this.a; }
}
class B extends A { c: f32 = 2.; constructor(a: f32) { super(a); } override v(): f32 { return this.a * 3.; } }
export function t(x: f32): f32 { const b = new B(x); return b.t + b.c; }`,
      8,
    ],
  ];
  for (const [name, source, value] of forms)
    it(`is the override ${name}`, () => {
      expect(at2(source)).toBe(value);
    });

  it('keeps the constructor of the base when nothing it runs is overridden', () => {
    const { result } = bothTake(`"use typeshade";
class A { t: f32; constructor(public a: f32) { this.t = this.v(); } v(): f32 { return this.a; } w(): f32 { return 1.; } }
${above('override w(): f32 { return this.a * 3.; }')}${madeB}`);
    expect(result.eval('t', [2])).toBe(2);
    expect(result.wgsl).not.toContain('B_super_A_new');
  });

  it('keeps a write to a field that the derived class sets again', () => {
    const b = above('b: f32 = 3.; override v(): f32 { this.b = 9.; return this.a * this.b; }');
    const source = `${BASE}${b}export function t(x: f32): f32 { const b = new B(x); return b.t + b.b * 100.; }`;
    expect(at2(source)).toBe(318);
  });
});

describe('an override that a base constructor calls too early', () => {
  it('may not read a parameter property of the derived class', () => {
    bothRefuse(
      `${BASE}class B extends A {
  constructor(a: f32, public b: f32) { super(a); }
  override v(): f32 { return this.a * this.b; }
}
export function t(x: f32): f32 { return new B(x, 3.).t; }`,
      'TS8035',
      early('B.v', 'b'),
    );
  });

  it('may not read an initialized field, with no constructor on either class', () => {
    bothRefuse(
      `"use typeshade";
class A { t: f32 = this.v(); v(): f32 { return 1.; } }
class B extends A { b: f32 = 3.; override v(): f32 { return this.b; } }
export function t(): f32 { return new B().t; }`,
      'TS8035',
      early('B.v', 'b'),
    );
  });

  it('may not read a private field, where JavaScript throws', () => {
    bothRefuse(
      `${BASE}class B extends A { #p: f32 = 2.; override v(): f32 { return this.#p; } }
${madeB}`,
      'TS8035',
      `"B.v" reads "this.#p" while the constructor of "A" runs, before "B" gives "#p" a value: ` +
        `JavaScript throws a TypeError there. Move the call out of "A", to the constructor of ` +
        `"B" after "super(...)".`,
    );
  });

  it('may read it in the two forms that the sentence names', () => {
    expect(
      at2(`"use typeshade";
class A { t: f32 = 0.; constructor(public a: f32) {} v(): f32 { return this.a; } }
class B extends A {
  constructor(a: f32, public b: f32) { super(a); this.t = this.v(); }
  override v(): f32 { return this.a * this.b; }
}
export function t(x: f32): f32 { return new B(x, 3.).t; }`),
    ).toBe(6);
    expect(
      at2(`"use typeshade";
class A { t: f32; constructor(public a: f32, public b: f32) { this.t = this.v(); } v(): f32 { return this.a; } }
class B extends A { constructor(a: f32, b: f32) { super(a, b); } override v(): f32 { return this.a * this.b; } }
export function t(x: f32): f32 { return new B(x, 3.).t; }`),
    ).toBe(6);
  });

  it('may read it where the base constructor ran an override that sets it', () => {
    const source = (body: string, init: string): string => `"use typeshade";
class A {
  t: f32 = 0.;
  constructor(public a: f32) { ${body} }
  init(): void {}
  v(): f32 { return this.a; }
}
class B extends A {
  n: f32 = 5.;
  override init(): void { ${init} }
  override v(): f32 { return this.n; }
}
export function t(x: f32): f32 { const b = new B(x); return b.t * 10. + b.n; }`;
    expect(at2(source('this.init(); this.t = this.v();', 'this.n = 3.;'))).toBe(35);
    for (const [body, init] of [
      ['this.t = this.v(); this.init();', 'this.n = 3.;'],
      ['this.init(); this.t = this.v();', 'if (this.a > 1.) { return; } this.n = 3.;'],
      ['if (a > 9.) { this.init(); this.t = this.v(); } this.t = this.v();', 'this.n = 3.;'],
    ] as const) {
      bothRefuse(source(body, init), 'TS8035', early('B.v', 'n'));
    }
  });

  it('keeps a value that an override set while the classes between run', () => {
    const source = `"use typeshade";
class A { t: f32 = 0.; constructor(public a: f32) { this.init(); } init(): void {} v(): f32 { return 0.; } }
class M extends A { m: f32 = this.v(); constructor(a: f32) { super(a); this.t = this.v(); } }
class B extends M {
  n: f32 = 5.;
  constructor(a: f32) { super(a); }
  override init(): void { this.n = 3.; }
  override v(): f32 { return this.n; }
}
export function t(x: f32): f32 { const b = new B(x); return b.t * 100. + b.m * 10. + b.n; }`;
    expect(at2(source)).toBe(335);
  });

  it('keeps such a value until the initializer of the field ends', () => {
    const source = `"use typeshade";
class A { constructor(public a: f32) { this.init(); } init(): void {} v(): f32 { return 0.; } }
class C extends A { n: f32 = this.v(); constructor(a: f32) { super(a); } override init(): void { this.n = 4.; } }
class D extends C { constructor(a: f32) { super(a); } override v(): f32 { return this.n * 2.; } }
export function t(x: f32): f32 { return new D(x).n; }`;
    expect(at2(source)).toBe(8);
  });

  it('is no value where another method of the name would set the field', () => {
    bothRefuse(
      `"use typeshade";
class K { z: f32 = 0.; go<T extends A>(q: T): f32 { q.init(); return 1.; } }
class L { z: f32 = 0.; go<T extends A>(q: T): f32 { return 2.; } }
class A {
  t: f32 = 0.;
  constructor(public a: f32) { const l = new L(); const r = l.go(this); this.t = this.v() + r; }
  init(): void {}
  v(): f32 { return 0.; }
}
class B extends A {
  n: f32 = 5.;
  override init(): void { this.n = 3.; }
  override v(): f32 { return this.n; }
}
${madeB}`,
      'TS8035',
      early('B.v', 'n'),
    );
  });

  it('is no fault of an override that a method handed "this" does not call', () => {
    const source = (cmp: string, v: string): string => `"use typeshade";
class A {
  t: f32;
  constructor(public a: f32) { this.t = this.cmp(this); }
  cmp(o: A): f32 { return ${cmp}; }
  v(): f32 { return this.a; }
}
class B extends A { b: f32 = 2.; override v(): f32 { return ${v}; } }
export function t(x: f32): f32 { return new B(x).t; }`;
    expect(at2(source('o.a', 'this.b'))).toBe(2);
    expect(at2(source('o.v()', 'this.a * 3.'))).toBe(6);
    bothRefuse(source('o.v()', 'this.b'), 'TS8035', early('B.v', 'b'));
  });

  it('may read a field that it sets first through a const that names "this"', () => {
    const source = (body: string): string => `"use typeshade";
class A { t: f32; constructor(public a: f32) { this.t = this.v(); } v(): f32 { return this.a; } }
class B extends A { b: f32 = 5.; override v(): f32 { ${body} return this.a + this.b; } }
export function t(x: f32): f32 { return new B(x).t; }`;
    expect(at2(source('const me = this; me.b = 3.;'))).toBe(5);
    const refused = [
      'const me = this; if (me.a > 9.) { me.b = 3.; }',
      'const me = new B(1.); me.b = 3.;',
    ];
    for (const body of refused) bothRefuse(source(body), 'TS8035', early('B.v', 'b'));
  });

  it('is no fault of a class that nothing constructs', () => {
    const b = 'class B extends A { b: f32 = 3.; override v(): f32 { return this.b; } }';
    expect(at2(`${BASE}${b}\nexport function t(x: f32): f32 { return new A(x).t; }`)).toBe(2);
  });

  it('may not write a field that has no value after "super(...)"', () => {
    bothRefuse(
      `"use typeshade";
class A { constructor(public a: f32) { this.init(); } init(): void { this.a = 1.; } }
class B extends A { b!: f32; override init(): void { this.b = 9.; } }
export function t(x: f32): f32 { return new B(x).b; }`,
      'TS8035',
      `"B.init" writes "this.b" while the constructor of "A" runs, and the declaration of "b" in ` +
        `"B" then sets it to undefined in JavaScript. Move the call out of "A", to the ` +
        `constructor of "B" after "super(...)", or declare "b" in "A".`,
    );
  });

  it('may not be a field that holds a function', () => {
    bothRefuse(
      `"use typeshade";
class A { t: f32; constructor(public a: f32) { this.t = this.v(); } v = (): f32 => this.a; }
class B extends A { override v = (): f32 => this.a * 3.; }
${madeB}`,
      'TS8035',
      `The constructor of "A" calls "this.v" before "B" gives the field "v" its function. Write ` +
        `"v" as a method, "v(…) { … }".`,
    );
  });
});
