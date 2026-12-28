// Verifies: Rule 7.2, Rule 7.10 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../testing/both-halves.js';
import { takesAsTypeScript } from '../../testing/typescript-value.js';

const program = (members: string, value: string, declared = ''): string => `"use typeshade";
class A { ${members} }
${declared}
function id(o: A): A { return o; }
export function t(x: f32): f32 { return ${value}; }`;

const V = 'v(): f32 { return this.a; }';

const says = (
  field = 'a',
  fix = `Give "${field}" an initializer, or move the read below the assignment that sets it.`,
): string =>
  `This reads "${field}" of an object while the constructor of "A" runs, before "${field}" has a ` +
  `value: JavaScript reads undefined there. ${fix}`;

describe('a class field that the same construction sets later (change 0098, amendment 3)', () => {
  it.each([
    [`t: f32; a: f32; constructor(q: f32) { this.t = this.v(); this.a = q; } ${V}`, 'new A(x).t'],
    ['t: f32; a: f32; constructor(q: f32) { this.t = this.a; this.a = q; }', 'new A(x).t'],
    ['t: f32; a: f32; constructor(q: f32) { this.t = id(this).a; this.a = q; }', 'new A(x).t'],
    ['a: f32; constructor(q: f32) { this.a += q; }', 'new A(x).a'],
    ['a: f32; constructor(q: f32) { this.a = this.a + q; }', 'new A(x).a'],
    [
      'a: f32; constructor(q: f32) { this.add(q); } add(q: f32): void { this.a += q; }',
      'new A(x).a',
    ],
    [
      `t: f32; a: f32; constructor(q: f32) { if (q > 0.) { this.a = q; } this.t = this.v(); } ${V}`,
      'new A(x).t',
    ],
    [
      't: f32; a: array<f32, 2>; constructor(q: f32) { this.t = this.a[0]; this.a = [q, q]; }',
      'new A(x).t',
    ],
  ])('may not be read first: %s', (members, value) => {
    bothRefuse(program(members, value), 'TS8035', says());
  });

  it('names a private field as it is written', () => {
    bothRefuse(
      program(
        't: f32; #a: f32; constructor(q: f32) { this.t = this.#a; this.#a = q; }',
        'new A(x).t',
      ),
      'TS8035',
      says('#a'),
    );
  });

  it('may not be read by an initializer above its own', () => {
    bothRefuse(
      program(`t: f32 = this.v(); a: f32 = 3.; ${V}`, 'new A().t'),
      'TS8035',
      says('a', 'Move the read below the declaration of "a".'),
    );
  });

  it('may not be read in the base where the derived class sets it', () => {
    bothRefuse(
      program(
        `a: f32; t: f32; constructor() { this.t = this.v(); } ${V}`,
        'new D(x).t',
        'class D extends A { constructor(q: f32) { super(); this.a = q; } }',
      ),
      'TS8035',
      says(),
    );
  });

  it.each([
    [
      `t: f32; a: f32; constructor(q: f32) { this.a = q; this.t = this.v(); } ${V}`,
      'new A(x).t',
      2,
    ],
    [`a: f32 = 3.; t: f32 = this.v(); ${V}`, 'new A().t', 3],
    ['a: f32 = 0.; constructor(q: f32) { this.a += q; }', 'new A(x).a', 2],
    [
      't: f32; a: f32; constructor(q: f32) { this.set(q); this.t = this.a; } set(q: f32): void { this.a = q; }',
      'new A(x).t',
      2,
    ],
    [
      't: f32; a: f32; constructor(q: f32) { if (q > 0.) { this.a = q; } else { this.a = 1.; } this.t = this.a; }',
      'new A(x).t',
      2,
    ],
    [
      't: f32; a: f32 | undefined; constructor(q: f32) { this.t = this.a ?? 7.; this.a = q; }',
      'new A(x).t',
      7,
    ],
  ])('may be read after it, and an optional field before it: %s', (members, value, want) => {
    takesAsTypeScript(program(members, value), 't', [2], want);
  });
});

describe('a class field that is no such read (change 0098, amendment 3)', () => {
  it.each([
    ['a: f32; constructor() {}', 'new A().a', 0],
    ['a: array<f32, 4>; constructor(q: f32) { this.a[0] = q; }', 'new A(x).a[0]', 2],
    [
      'a: array<f32, 4>; constructor(q: f32) { for (let i = 0; i < 4; i++) { this.a[i] = q; } }',
      'new A(x).a[3]',
      2,
    ],
    ['a: vec3; constructor(q: f32) { this.a.x = q; this.a = vec3(q); }', 'new A(x).a.x', 2],
    ['t: f32 = this.a * 2.; constructor(public a: f32) {}', 'new A(x).t', 4],
  ])('keeps its value: %s', (members, value, want) => {
    const { compiler, result } = bothHalves(program(members, value));
    expect(compiler).toEqual([]);
    expect(result.eval('t', [2])).toBe(want);
  });
});

describe('which object a construction sets (change 0098, amendment 3)', () => {
  const C = 'class C { a: f32; constructor(q: f32) { this.a = q; } }';
  const BASE = 'a: f32; t: f32; constructor() { this.t = this.a > 0. ? 1. : 5.; }';

  it.each([
    [
      'another class sets a field of the same name',
      program(
        'a: f32; t: f32; constructor(q: f32) { const c = new C(q); this.t = this.a > 0. ? 1. : c.a; }',
        'new A(x).t',
        C,
      ),
      2,
    ],
    [
      'only a class beside it sets the field',
      program(
        BASE,
        'new D().t',
        'class D extends A { d: f32 = 1.; }\nclass E extends A { constructor() { super(); this.a = 2.; } }',
      ),
      5,
    ],
    [
      'a method runs often after the value',
      program(
        `n: f32 = 0.; a: f32; t: f32; constructor(q: f32) { this.k(); this.a = q; ${'this.k(); '.repeat(70)}this.t = this.a; } k(): void { this.n += 1.; }`,
        'new A(x).t',
      ),
      2,
    ],
  ])('takes the read where %s', (_, source, want) => {
    takesAsTypeScript(source, 't', [2], want);
  });

  it.each([
    [
      'a: vec3; t: f32; constructor(q: f32) { this.a.x = q; this.t = this.a.y; this.a = vec3(q); }',
      'new A(x).t',
    ],
    [
      'a: f32 | null; t: f32; constructor(q: f32) { this.t = this.a === null ? 7. : 8.; this.a = q; }',
      'new A(x).t',
    ],
  ])('refuses the read after a write to a part, and of null: %s', (members, value) => {
    bothRefuse(program(members, value), 'TS8035', says());
  });

  it('refuses the read in the base for the class that sets the field below', () => {
    const below = 'class E extends A { constructor() { super(); this.a = 2.; } }';
    bothRefuse(program(BASE, 'new E().t', below), 'TS8035', says());
  });
});

describe('a read that reaches one of two objects (change 0098, amendment 3)', () => {
  const derived = (body: string, read = 'new D(x).k'): string => `"use typeshade";
class A {
  t: f32 = 0.;
  constructor(public a: f32) { this.t = this.v(); }
  v(): f32 { return this.a; }
}
let g: D;
class D extends A {
  b: f32;
  k: f32 = 0.;
  constructor(q: f32) { super(q); ${body} this.b = 5.; }
  override v(): f32 { g = { ...this }; return 1.; }
}
function pick(a: D, b: D, w: bool): D { if (w) { return a; } return b; }
function rd(o: D): f32 { return o.b; }
export function t(x: f32): f32 { const d = new D(x); return ${read.replace('new D(x)', 'd')}; }`;
  const own = says()
    .replace(/"A" runs/, '"D" runs')
    .replaceAll('"a"', '"b"');
  const through = (cls: string): string =>
    `This reads "b" through "g", which was given the object while the constructor of "${cls}" ran, ` +
    `before "b" had a value. Give "g" the object after its construction.`;

  it.each([
    ['a choice', 'this.k = (q > 5. ? this : g).b;', 'this.k = (q < 5. ? g : this).b;'],
    ['an argument', 'this.k = rd(q > 5. ? this : g);', 'this.k = rd(q < 5. ? g : this);'],
    ['a result', 'this.k = pick(this, g, q > 5.).b;', 'this.k = pick(g, this, q < 5.).b;'],
    [
      'a local',
      'let o: D = { ...g }; if (q > 5.) { o = { ...this }; } this.k = o.b;',
      'let o: D = { ...this }; if (q < 5.) { o = { ...g }; } this.k = o.b;',
    ],
  ])('is refused through %s, in both orders', (_, first, second) => {
    bothRefuse(derived(first), 'TS8035', own);
    bothRefuse(derived(second), 'TS8035', through('A'));
  });

  it('is refused through an array, in both orders', () => {
    for (const [items, sentence] of [
      ['{ ...this }, { ...g }', own],
      ['{ ...g }, { ...this }', through('A')],
    ] as const) {
      const { compiler, editor } = bothHalves(
        derived(`const xs: array<D, 2> = [${items}]; this.k = xs[i32(q) - 1].b;`),
      );
      expect(compiler).toEqual([`typeshade TS8035: ${sentence}`]);
      expect(editor).toContain(`typeshade TS8035: ${sentence}`);
    }
  });

  it('is refused through a variable that a branch gives again', () => {
    for (const read of ['new D(x).k', 'g.b']) {
      const use = read === 'g.b' ? '' : 'this.k = g.b;';
      bothRefuse(derived(`if (q > 5.) { g = { ...this }; } ${use}`, read), 'TS8035', through('D'));
      bothRefuse(
        derived(`if (q < 5.) { this.k = 0.; } else { g = { ...this }; } ${use}`, read),
        'TS8035',
        through('A'),
      );
    }
  });

  it.each(['q > 5. ? this : g', 'q < 5. ? g : this'])(
    'is refused where only the other object is set later: %s',
    (objects) => {
      const source = `"use typeshade";
let g: P;
class P {
  b: f32;
  k: f32 = 0.;
  constructor(q: f32, f: (o: P) => void) { this.k = (${objects}).b; g = { ...this }; f(this); }
}
function set(o: P): void { o.b = 3.; }
function none(o: P): void {}
export function t(x: f32): f32 { const o = new P(x + 9., set); return new P(x, none).k + o.k; }`;
      const { compiler } = bothHalves(source);
      expect(compiler.length).toBeGreaterThan(0);
      expect(compiler.every((line) => line.startsWith('typeshade TS8035: This reads "b"'))).toBe(
        true,
      );
    },
  );
});

describe('what a call leaves of the fields with no value (change 0098, amendment 3)', () => {
  const fields = Array.from({ length: 80 }, (_, i) => `f${i}`);

  it('takes a class of 80 fields that calls give their values', () => {
    const inBody = program(
      `n: f32 = 0.; ${fields.map((f) => `${f}: f32;`).join(' ')} t: f32;
       constructor(q: f32) { ${fields.map((f) => `this.${f} = this.k(q);`).join(' ')} this.t = this.f0; }
       k(q: f32): f32 { this.n += 1.; return q; }`,
      'new A(x).t',
    );
    takesAsTypeScript(inBody, 't', [2], 2);
    const inInitializers = program(
      `n: f32 = 0.; ${fields.map((f) => `${f}: f32 = this.k(1.);`).join(' ')} t: f32 = this.f0;
       k(q: f32): f32 { this.n += 1.; return q; }`,
      'new A().t',
    );
    takesAsTypeScript(inInitializers, 't', [2], 1);
  });

  const recursion = (last: string): string => `"use typeshade";
let h: A;
class A {
  t: f32 = 0.;
  a: f32;
  constructor(q: f32) { h = { ...this }; r(2, q); this.t = h.a; this.a = q; }
}
function r(n: i32, q: f32): void { if (n > 0) { r(n - 1, q); } else { ${last} } }
export function t(x: f32): f32 { return new A(x).t; }`;

  it('takes a field that a recursion sets on every path, and refuses one that it may leave', () => {
    const { compiler, result } = bothHalves(recursion('h.a = q;'));
    expect(compiler).toEqual([]);
    expect(result.eval('t', [2])).toBe(2);
    expect(bothHalves(recursion('if (q > 5.) { h.a = q; }')).compiler).toEqual([
      `typeshade TS8035: This reads "a" through "h", which was given the object while the ` +
        `constructor of "A" ran, before "a" had a value. Give "h" the object after its construction.`,
    ]);
  });

  it.each([
    'k(q: f32): f32 { return this.m(); } m(): f32 { return id(this).a; }',
    'k(q: f32): f32 { const c = { ...this }; return c.a; }',
  ])('refuses a read that a call reaches: %s', (methods) => {
    const members = `a: f32; t: f32; constructor(q: f32) { this.t = this.k(q); this.a = q; } ${methods}`;
    bothRefuse(program(members, 'new A(x).t'), 'TS8035', says());
  });
});

describe('a call through a field with no value, and one that gives its object back', () => {
  const parts =
    'class I { j: f32 = 5.; k: f32 = 2.; add(v: f32): void { this.k += v; } set kk(v: f32) { this.k = v; } }\n' +
    'function inc(a: array<f32, 2>, q: f32): void { a[0] += q; }';

  it.each([
    [
      'i',
      't: f32; i: I; constructor(q: f32) { this.i.add(q); this.t = this.i.k; this.i = new I(); }',
    ],
    [
      'i',
      't: f32; i: I; constructor(q: f32) { this.i.kk = q; this.t = this.i.j; this.i = new I(); }',
    ],
    [
      'i',
      't: f32; i: I; constructor(q: f32) { this.m(q); this.t = this.i.k; this.i = new I(); } m(q: f32): void { this.i.add(q); }',
    ],
    [
      'a',
      't: f32; a: array<f32, 2>; constructor(q: f32) { inc(this.a, q); this.t = this.a[0]; this.a = [q, q]; }',
    ],
  ])('refuses each read of %s that stands before its value: %s', (field, members) => {
    const { compiler, editor } = bothHalves(program(members, 'new A(x).t', parts));
    const sentence = `typeshade TS8035: ${says(field)}`;
    expect(compiler).toEqual([sentence, sentence]);
    expect(editor).toEqual(compiler);
  });

  it.each([
    'k0(): A { return this.k1(); } k1(): A { return this; }',
    'k0(): A { return id(this); }',
    'k0(): A { if (this.t > 1.) { return id(this); } return this; }',
  ])('keeps the fields that the call does not name: %s', (methods) => {
    const members = `t: f32 = 0.; f: f32; constructor(q: f32) { this.t = this.k0().f; this.f = q; } ${methods}`;
    bothRefuse(program(members, 'new A(x).t'), 'TS8035', says('f'));
    const after = `t: f32 = 0.; f: f32; constructor(q: f32) { this.f = q; this.t = this.k0().f; } ${methods}`;
    takesAsTypeScript(program(after, 'new A(x).t'), 't', [2], 2);
  });

  it.each([
    ['a method', 'class H { o: A; keep(a: A): void { this.o = a.self(); } }', 'h.keep(this);'],
    [
      'a function',
      'class H { o: A; }\nfunction put(h: H, a: A): void { h.o = id(a); }',
      'put(h, this);',
    ],
    [
      'a name of its own',
      'class H { o: A; }\nfunction put(h: H, a: A): void { const o = id(a); h.o = o; }',
      'put(h, this);',
    ],
    [
      'a list',
      'class H { o: A; }\nfunction put(h: H, a: A): void { const l = [id(a)]; h.o = l[0]; }',
      'put(h, this);',
    ],
  ])(
    'refuses the read of an object that %s stores after a call gave it back',
    (_, holder, keep) => {
      const members =
        `t: f32; f: f32; constructor(q: f32) { const h = new H(); ${keep} this.t = h.o.f; this.f = q; } ` +
        'self(): A { return this; }';
      const { compiler } = bothHalves(program(members, 'new A(x).t', holder));
      expect(compiler).toContain(`typeshade TS8035: ${says('f')}`);
    },
  );

  it('follows a module variable through the calls that name it', () => {
    const source = `"use typeshade";
let g: A;
let h: A;
class A {
  t: f32;
  f: f32;
  constructor(q: f32) { this.k(); move(); this.t = rd(); this.f = q; }
  k(): void { g = { ...this }; }
}
function move(): void { h = g; }
function rd(): f32 { return inner(); }
function inner(): f32 { return h.f; }
export function t(x: f32): f32 { return new A(x).t; }`;
    bothRefuse(
      source,
      'TS8035',
      `This reads "f" through "h", which was given the object while the constructor of "A" ran, ` +
        `before "f" had a value. Give "h" the object after its construction.`,
    );
  });
});
