// Verifies: Rule 8.8, Rule 8.18, Rule 8.25 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { load } from '../../testing/growing-load.js';

const HEAD = `
class Cell {
  v: f32 = 0.;
  a: array<f32, 2> = [0., 0.];
  tick(): void { this.v += 1.; }
}
class Holder { q: array<Cell, 2> = [new Cell(), new Cell()]; }
function set(c: Cell): void { c.v = 3.; }
function add(c: Cell): void { c.v += 1.; }
function over(c: Cell): bool { c.v += 1.; return c.v > 5.; }
function under(c: Cell): bool { c.v += 1.; return c.v < 100.; }
function read(c: Cell): f32 { return c.v; }
function addAndRead(c: Cell): f32 { c.v += 1.; return c.v; }
function sum(s: f32, c: Cell): f32 { c.v += 1.; return s + c.v; }
function count(a: Cell, c: Cell): Cell { a.v += c.v; return a; }
function same(q: array<Cell, 2>): array<Cell, 2> { return q; }
function make(): array<Cell, 2> { return [new Cell(), new Cell()]; }
function setAll(c: Cell, i: i32, q: array<Cell, 2>): void { q[i].v = 6.; }
function sumAll(s: f32, c: Cell, i: i32, q: array<Cell, 2>): f32 { q[i].v = 6.; return s; }
function go(q: array<Cell, 2>): f32 { q.forEach(add); return q[0].v; }
`;

const program = (declarations: string, body: string): string =>
  `${HEAD}${declarations}
function run(): f32 {
  let s = 0.;
  const q: array<Cell, 2> = [new Cell(), new Cell()];
  const d = new Cell();
  q[0].v = 7.; q[1].v = 8.; d.v = 2.;
  ${body}
  return s * 1009. + q[0].v * 131. + q[1].v * 17. + d.v;
}`;

const { Transpiler } = (
  globalThis as unknown as {
    Bun: { Transpiler: new (o: { loader: 'ts' }) => { transformSync(text: string): string } };
  }
).Bun;

const inJavaScript = (source: string): number => {
  const erased = new Transpiler({ loader: 'ts' }).transformSync(source);
  const run = new Function('f32', `${erased}\nreturn run();`) as unknown as (
    f32: unknown,
  ) => number;
  return run(Math.fround);
};

const onTheCpu = async (source: string): Promise<number> => {
  const m = await load(
    `"use typeshade";\n${source.replace('function run()', 'export function run()')}`,
  );
  try {
    return (await m.call.run!()) as number;
  } finally {
    m.dispose();
  }
};

const ENTRIES = `
declare const out: storage<array<f32>, 'read_write'>;
@compute([1]) export function main(): void { out[0] = run(); }
`;

type Case = readonly [name: string, declarations: string, body: string];

const EACH = 'q.forEach(set); return q[1].v;';

const receivers: readonly Case[] = [
  [
    'an instance method',
    `class K { go(q: array<Cell, 2>): f32 { ${EACH} } }`,
    's = new K().go(q);',
  ],
  ['a static method', `class K { static go(q: array<Cell, 2>): f32 { ${EACH} } }`, 's = K.go(q);'],
  ['a local arrow', '', `const f = (q: array<Cell, 2>): f32 => { ${EACH} }; s = f(q);`],
  ['a local function', '', `function f(q: array<Cell, 2>): f32 { ${EACH} } s = f(q);`],
  [
    'a generic function',
    `function f<T>(q: array<Cell, 2>, t: T): f32 { ${EACH} }`,
    's = f(q, 1.);',
  ],
  [
    'a function that takes the callback',
    'function f(q: array<Cell, 2>, g: (c: Cell) => void): void { q.forEach(g); }',
    'f(q, set);',
  ],
  [
    'a function that takes the callback, handed two of them',
    'function f(q: array<Cell, 2>, g: (c: Cell) => f32): f32 { return q.map(g)[0]; }',
    's = f(q, read) + f(q, addAndRead);',
  ],
  [
    'a function that hands the callback on',
    'function f(q: array<Cell, 2>, g: (c: Cell) => void): void { q.forEach(g); } ' +
      'function h(q: array<Cell, 2>, g: (c: Cell) => void): void { f(q, g); }',
    'h(q, add);',
  ],
  [
    'a function that calls the callback in a loop',
    'function f(q: array<Cell, 2>, g: (c: Cell) => void): void { for (const c of q) { g(c); } }',
    'f(q, add);',
  ],
  [
    'a function that calls the callback on one object',
    'function f(c: Cell, g: (c: Cell) => void): void { g(c); }',
    'f(d, add); f(q[1], set);',
  ],
  [
    'an arrow written as the argument',
    '',
    'const hs: array<Holder, 2> = [new Holder(), new Holder()]; ' +
      'hs.forEach((h) => { h.q.forEach(add); }); s = hs[1].q[0].v;',
  ],
  [
    'a constructor',
    'class K { n: f32 = 0.; constructor(q: array<Cell, 2>) { q.forEach(add); this.n = q[1].v; } }',
    's = new K(make()).n;',
  ],
  [
    'a function that hands it to a local function',
    'function h(q: array<Cell, 2>): f32 { function f(p: array<Cell, 2>): void { p.forEach(add); } f(q); return q[1].v; }',
    's = h(q);',
  ],
  [
    'a new array from a call that writes, in a generic function',
    'function touch(c: Cell): array<Cell, 2> { c.v += 1.; return [new Cell(), new Cell()]; } ' +
      'function made(q: array<Cell, 2>): array<Cell, 2> { q.forEach(add); return [new Cell(), new Cell()]; } ' +
      'function f<T>(q: array<Cell, 2>, t: T): f32 { q.forEach(add); return q[0].v; }',
    's = f(made(touch(d)), 1.);',
  ],
  [
    'an array at an index that a call writes, in a generic function',
    'function at(c: Cell): i32 { c.v += 1.; return 1; } ' +
      'function f<T>(q: array<Cell, 2>, t: T): f32 { q.forEach(add); return q[0].v; }',
    'const hs: array<Holder, 3> = [new Holder(), new Holder(), new Holder()]; ' +
      's = f(hs[at(d)].q, 1.) + hs[1].q[0].v * 10. + hs[2].q[0].v * 100.;',
  ],
  [
    'a constructor that hands it to super',
    'class A { n: f32 = 0.; constructor(q: array<Cell, 2>) { q.forEach(add); this.n = q[1].v; } } ' +
      'class K extends A { constructor(q: array<Cell, 2>) { super(q); } }',
    's = new K(make()).n;',
  ],
  [
    'an inherited method',
    'class A { go(q: array<Cell, 2>): f32 { q.forEach(add); return q[0].v; } } ' +
      'class K extends A { m: f32 = 0.; }',
    's = new K().go(q);',
  ],
  [
    'a method that another class overrides',
    'class A { go(q: array<Cell, 2>): f32 { return q[0].v; } ' +
      'all(q: array<Cell, 2>): f32 { return this.go(q); } } ' +
      'class K extends A { go(q: array<Cell, 2>): f32 { q.forEach(add); return q[0].v; } }',
    's = new K().all(q) * 10. + new A().all(q);',
  ],
  [
    'a method of its own part',
    'class K { q: array<Cell, 2> = [new Cell(), new Cell()]; ' +
      'go(q: array<Cell, 2>): void { q.forEach(add); } all(): void { this.go(this.q); } }',
    'const k = new K(); k.all(); s = k.q[0].v;',
  ],
];

const METHOD = 'class K { go(q: array<Cell, 2>): f32 { q.forEach(add); return q[0].v; } } ';

const calls: readonly Case[] = [
  ['a part', METHOD, 'const h = new Holder(); s = new K().go(h.q) + h.q[1].v;'],
  ['a second name', METHOD, 'const r = q; s = new K().go(r);'],
  ['a new array', METHOD, 's = new K().go(make()) + new K().go([new Cell(), new Cell()]);'],
  [
    'an array in a loop',
    METHOD,
    'const k = new K(); for (let i = 0; i < 3; i++) { s += k.go(q); }',
  ],
  ['an array between two reads', METHOD, 's = q[0].v + new K().go(q) * 3. + q[0].v;'],
  [
    'a parameter',
    `${METHOD} function f(q: array<Cell, 2>, k: K): f32 { return k.go(q); }`,
    's = f(q, new K());',
  ],
  [
    'a part of a parameter',
    'class K { go(h: Holder): void { h.q.forEach(add); } }',
    'const h = new Holder(); new K().go(h); s = h.q[0].v;',
  ],
  [
    'an array the method replaces first',
    'class K { go(q: array<Cell, 2>): f32 { q = make(); q.forEach(add); return q[0].v; } }',
    's = new K().go(q);',
  ],
];

const arrays: readonly Case[] = [
  ['forEach', '', 'q.forEach(set);'],
  ['map', '', 'const m = q.map(addAndRead); s = m[0] + m[1];'],
  ['some', '', 'if (q.some(over)) { s = 1.; }'],
  ['every', '', 'if (q.every(under)) { s = 1.; }'],
  ['findIndex', '', 's = f32(q.findIndex(over));'],
  ['findLastIndex', '', 's = f32(q.findLastIndex(over));'],
  ['reduce', '', 's = q.reduce(sum, 0.);'],
  ['a callback that writes the array it is given', '', 'q.forEach(setAll);'],
  ['reduce, and a callback that writes the array it is given', '', 's = q.reduce(sumAll, 0.);'],
];

const onAParameter = arrays.map(([name, , body]): Case => [
  name,
  `function f(q: array<Cell, 2>): f32 { let s = 0.; ${body} return s; }`,
  's = f(q);',
]);

const objects: readonly Case[] = [
  ['the array a function gives back as it is', '', 'same(q).forEach(set);'],
  ['that array, asked with some', '', 'if (same(q).some(over)) { s = 1.; }'],
  ['a new array', '', 'make().forEach(set);'],
  ['a new array, asked with some', '', 'if (make().some(over)) { s = 1.; }'],
  ['the object a function gives back as it is, handed on', '', 's = q[0].v + go(same(q)) * 10.;'],
  ['that object, handed on through two calls', '', 's = go(same(same(q)));'],
  [
    'the object that each return of a function names',
    'function sm(q: array<Cell, 2>, b: bool): array<Cell, 2> { if (b) { return q; } return q; }',
    's = go(sm(q, q[0].v > 1.)) * 10. + go(same(sm(q, false)));',
  ],
  [
    'that object, handed to a function that writes it itself',
    'function put(q: array<Cell, 2>): f32 { q[0].v += 1.; return q[0].v; }',
    's = q[0].v + put(same(q)) * 10.;',
  ],
  [
    'an element, given back and handed on',
    'function one(c: Cell): Cell { return c; } ' +
      'function at(c: Cell): i32 { c.v += 1.; return 1; }',
    'set(one(q[at(d)]));',
  ],
  [
    'a parameter, given back and handed on in a method',
    'class K { go(p: array<Cell, 2>): f32 { return go(same(p)); } }',
    's = new K().go(q);',
  ],
  ['a new array, given back and handed on', '', 's = go(same(make()));'],
  ['an array given back in the test of a loop', '', 'while (go(same(q)) < 12.) { s += 1.; }'],
  ['an accumulator that starts new', '', 's = q.reduce(count, new Cell()).v;'],
  [
    'an accumulator that starts new, over the array of a returned this',
    'class K { q: array<Cell, 2> = [new Cell(), new Cell()]; me(): K { return this; } }',
    'const k = new K(); k.q[1].v = 4.; s = k.me().q.reduce(count, new Cell()).v;',
  ],
  [
    'a class of a namespace with the name of a class of the file',
    'class M { v: f32 = 0.; tick(): f32 { return this.v; } } ' +
      'namespace N { export class M { v: f32 = 0.; tick(): void { this.v += 1.; } } ' +
      'export function f(m: M): void { m.tick(); } }',
    'const m = new N.M(); N.f(m); s = m.v;',
  ],
  [
    'a class of the file with the name of a class of a namespace',
    'class M { v: f32 = 0.; tick(): void { this.v += 1.; } } ' +
      'namespace N { export class M { v: f32 = 0.; tick(): f32 { return this.v; } } ' +
      'export function f(m: M): f32 { return m.tick(); } } function f(m: M): void { m.tick(); }',
    'const m = new M(); f(m); s = m.v + N.f(new N.M());',
  ],
  [
    'a getter of a class of a namespace',
    'class M { v: f32 = 0.; get g(): f32 { return this.v; } } ' +
      'namespace N { export class M { v: f32 = 0.; get g(): f32 { this.v += 1.; return this.v; } } ' +
      'export function f(m: M): f32 { return m.g; } }',
    'const m = new N.M(); s = N.f(m) * 10. + m.v;',
  ],
];

const assigned: readonly Case[] = [
  [
    'each case of a switch with a default',
    'function f(c: Cell, n: u32): f32 { switch (n) { case 0: c = new Cell(); break; ' +
      'default: c = new Cell(); break; } c.v = 5.; return c.v; }',
    's = f(d, 0) + f(d, 1);',
  ],
  [
    'cases that fall through to one assignment',
    'function f(c: Cell, n: u32): f32 { switch (n) { case 0: case 1: c = new Cell(); break; ' +
      'default: c = new Cell(); break; } c.v = 5.; return c.v; }',
    's = f(d, 0) + f(d, 1) + f(d, 2);',
  ],
  [
    'the arm that does not return',
    'function f(c: Cell, n: u32): f32 { if (n > 0) { return 1.; } else { c = new Cell(); } ' +
      'c.v = 5.; return c.v; }',
    's = f(d, 0) + f(d, 1);',
  ],
  [
    'the arm that does not leave the loop',
    'function f(c: Cell, n: u32): f32 { for (let i: u32 = 0; i < 2; i++) { ' +
      'if (i >= n) { break; } c = new Cell(); c.v = 5.; } return 1.; }',
    's = f(d, 0) + f(d, 2);',
  ],
  [
    'the arm that does not continue',
    'function f(c: Cell, n: u32): f32 { for (let i: u32 = 0; i < 2; i++) { ' +
      'if (i < n) { continue; } c = new Cell(); c.v = 5.; } return 1.; }',
    's = f(d, 0) + f(d, 2);',
  ],
];

const HELD = `type Go = (q: array<Cell, 2>) => void;
class S {
  static go(q: array<Cell, 2>): void { q.forEach(set); }
  static no(q: array<Cell, 2>): void { q.forEach(add); }
  static all(h: Holder): void { h.q.forEach(set); }
  static sum(s: f32, h: Holder): f32 { h.q.forEach(add); return s + h.q[0].v; }
}
class M { m: f32 = 0.; go(q: array<Cell, 2>): void { q.forEach(set); } }
class F { f: Go; constructor(f: Go) { this.f = f; } run(q: array<Cell, 2>): void { this.f(q); } }
interface L { f: Go }
function each(q: array<Cell, 2>): void { q.forEach(set); }
function via(q: array<Cell, 2>, f: Go): void { f(q); }
function all(h: Holder): void { h.q.forEach(add); }
function pick(n: f32): Go { return n > 0. ? S.no : S.go; }
`;

const held: readonly Case[] = [
  ['a method, in a const', '', 'const k = new M(); const g = k.go; g(q);'],
  ['a method, handed on', '', 'const k = new M(); via(q, k.go);'],
  ['a static method, handed on', '', 'via(q, S.go);'],
  ['a choice of static methods, handed on', '', 'via(q, d.v > 1. ? S.no : S.go);'],
  ['a choice that reads the array it hands on', '', 'via(q, q[0].v > 1. ? S.no : S.go);'],
  ['an arrow function, handed on', '', 'via(q, (p: array<Cell, 2>): void => { p.forEach(set); });'],
  [
    'a function that a function takes and hands on',
    'function twice(q: array<Cell, 2>, f: Go): void { via(q, f); via(q, f); }',
    'twice(q, S.no);',
  ],
  [
    'a const of a const',
    'function h(q: array<Cell, 2>): void { const g = S.go; const f = g; f(q); }',
    'h(q);',
  ],
  [
    'a let that is assigned again',
    'function h(q: array<Cell, 2>, n: f32): void { let g = S.go; if (n > 1.) { g = S.no; } g(q); }',
    'h(q, d.v);',
  ],
  [
    'an element of an array',
    'function h(q: array<Cell, 2>, i: i32): void { const fs: array<Go, 2> = [S.go, S.no]; fs[i](q); }',
    'h(q, 1);',
  ],
  [
    'each element of an array, in a for-of',
    'function h(q: array<Cell, 2>): void { const fs: array<Go, 2> = [S.go, S.no]; ' +
      'for (const f of fs) { f(q); } }',
    'h(q);',
  ],
  [
    'each element of an array, in a forEach',
    'function h(q: array<Cell, 2>): void { const fs: array<Go, 2> = [S.go, S.no]; ' +
      'fs.forEach((f) => { f(q); }); }',
    'h(q);',
  ],
  ['the result of a call', 'function h(q: array<Cell, 2>): void { pick(1.)(q); }', 'h(q);'],
  ['the field of an object that calls it', '', 'const f = new F(S.go); f.run(q);'],
  [
    'the field of an object made by its constructor',
    'function h(q: array<Cell, 2>): void { const f = new F(S.go); f.f(q); }',
    'h(q);',
  ],
  [
    'the field of an object literal',
    'function h(q: array<Cell, 2>): void { const l: L = { f: S.go }; l.f(q); }',
    'h(q);',
  ],
  [
    'a static method, as a callback',
    '',
    'const hs: array<Holder, 2> = [new Holder(), new Holder()]; hs.forEach(S.all); s = hs[1].q[0].v;',
  ],
  [
    'a static method, as the callback of a reduce',
    '',
    'const hs: array<Holder, 2> = [new Holder(), new Holder()]; ' +
      's = hs.reduce(S.sum, 0.) * 10. + hs[1].q[1].v;',
  ],
  [
    'a function of the file, in a const, as a callback',
    '',
    'const hs: array<Holder, 2> = [new Holder(), new Holder()]; const g = all; hs.forEach(g); ' +
      's = hs[1].q[0].v;',
  ],
  [
    'a function of the file, called by a method',
    'class H { all(q: array<Cell, 2>): void { each(q); } }',
    'new H().all(q);',
  ],
  [
    'a function of the file, called by an arrow function',
    '',
    'const g = (p: array<Cell, 2>): void => { each(p); }; g(q);',
  ],
  [
    'a function of the file, called by a generic function',
    'function h<T>(q: array<Cell, 2>, t: T): void { each(q); }',
    'h(q, 1.);',
  ],
  [
    'a function of the file, handed to a method',
    'class H { via(q: array<Cell, 2>, f: Go): void { f(q); } }',
    'new H().via(q, each);',
  ],
  [
    'a static method that reads, beside one that writes, as callbacks',
    'class R { static read(h: Holder): f32 { return h.q[0].v; } ' +
      'static write(h: Holder): f32 { h.q.forEach(set); return 1.; } }',
    'const hs: array<Holder, 2> = [new Holder(), new Holder()]; ' +
      's = hs.map(R.read)[1] * 100. + hs.map(R.write)[1] * 10.; s += hs.map(R.read)[1];',
  ],
  [
    'a static method that reads its own parameter, beside one that writes',
    'class R { static read(q: array<Cell, 2>): f32 { return q[0].v; } ' +
      'static write(q: array<Cell, 2>): f32 { q.forEach(set); return 1.; } ' +
      'static held(q: array<Cell, 2>): f32 { const f = R.read; return f(q); } }',
    'const g = R.write; s = R.held(q) * 10.; s += g(q); s += R.held(q);',
  ],
  [
    'a static method, assigned to a setter that calls it with its own array',
    'class H { q: array<Cell, 2> = [new Cell(), new Cell()]; n: f32 = 0.; set all(f: Go) { f(this.q); } }',
    'const k = new H(); k.all = S.no; s = k.q[0].v * 10. + k.q[1].v;',
  ],
  [
    'an element of an array with no written type',
    'function h(q: array<Cell, 2>, i: i32): void { const fs = [S.go, S.no]; fs[i](q); }',
    'h(q, 1);',
  ],
  [
    'each element of an array with no written type',
    'function h(q: array<Cell, 2>): void { const fs = [S.go, S.no]; for (const f of fs) { f(q); } }',
    'h(q);',
  ],
  [
    'the result of a call with no written type',
    'function one() { return S.go; } function h(q: array<Cell, 2>): void { one()(q); }',
    'h(q);',
  ],
  [
    'a field of an object that a call with no written type gives',
    'function one() { return new F(S.go); } ' +
      'function h(q: array<Cell, 2>): void { const f = one(); f.f(q); }',
    'h(q);',
  ],
  [
    'a field that a pattern names',
    'function h(q: array<Cell, 2>, l: L): void { const { f } = l; f(q); }',
    'h(q, { f: S.go });',
  ],
  [
    'a field that a pattern renames',
    'function h(q: array<Cell, 2>, l: L): void { const { f: g } = l; g(q); }',
    'h(q, { f: S.go });',
  ],
  [
    'an element that a pattern names',
    'function h(q: array<Cell, 2>): void { const [f, g] = [S.go, S.no]; f(q); g(q); }',
    'h(q);',
  ],
  [
    'a static method that reads an array that has a name, beside one of another type that writes',
    'class R { static read(q: array<Cell, 2>): f32 { return q[0].v; } ' +
      'static write(c: Holder): f32 { c.q.forEach(set); return 1.; } } ' +
      'function h(q: array<Cell, 2>): f32 { const f = R.read; return f(q); } ' +
      'function w(c: Holder): f32 { const f = R.write; return f(c); }',
    's = h(same(q)) + w(new Holder());',
  ],
  [
    'a static method that reads, beside one that writes a type alias',
    'type Two = array<Cell, 2>; class R { static read(q: array<Cell, 2>): f32 { return q[0].v; } ' +
      'static write(q: Two): f32 { q.forEach(set); return 1.; } } ' +
      'function h(q: array<Cell, 2>): f32 { const f = R.read; return f(q); }',
    'const g = R.write; s = h(q) * 10.; s += g(q); s += h(q);',
  ],
  [
    'a choice of static methods whose parameter has a type alias',
    'type Two = array<Cell, 2>; class R { static a(q: Two): void { q.forEach(add); } ' +
      'static b(q: Two): void { q.forEach(set); } } ' +
      'function h(q: array<Cell, 2>, n: f32): void { let g = R.a; if (n > 1.) { g = R.b; } g(q); }',
    'h(q, d.v);',
  ],
].map(([name, declarations, body]) => [name!, HELD + declarations!, body!] as const);

const BOX = `
class Box {
  q: array<Cell, 2> = [new Cell(), new Cell()]; m: f32 = 2.; r: array<f32, 2> = [4., 5.];
  go(p: array<Cell, 2>): f32 { p.forEach(add); return this.m + p[0].v; }
}
class Outer { b: Box = new Box(); n: f32 = 3.; }
function rest(b: Box, p: array<Cell, 2>): f32 { p.forEach(add); return b.m + b.r[1]; }
function later(p: array<Cell, 2>, b: Box): f32 { const a = b.m; p[0].v += 1.; return b.m + a * 10.; }
function other(b: Box, c: Cell): f32 { c.v += 1.; return b.m + b.q[1].v; }
function outer(o: Outer, p: array<Cell, 2>): f32 { p.forEach(add); return o.n + o.b.m; }
function second(h: array<Box, 2>, p: array<Cell, 2>): f32 { p.forEach(add); return h[1].m; }
function inner(b: Box): f32 { return rest(b, b.q) + b.q[0].v; }
`;
const boxed = (name: string, body: string): Case => [
  name,
  BOX,
  `const k = new Box(); k.q[1].v = 6.; const o = new Outer(); ${body} s = s * 7. + k.q[0].v;`,
];

const parts: readonly Case[] = [
  boxed('that hands it on', 's = rest(k, k.q);'),
  boxed('that writes it itself, handed first', 's = later(k.q, k);'),
  boxed('and an element, beside another element', 's = other(k, k.q[0]);'),
  boxed('of a part of the object', 's = outer(o, o.b.q) + o.b.q[0].v * 3.;'),
  boxed(
    'of an element of an array',
    'const h: array<Box, 2> = [new Box(), new Box()]; s = second(h, h[1].q) + h[1].q[0].v * 3.;',
  ),
  boxed('of a parameter', 's = inner(k);'),
  boxed('of the object of a method', 's = k.go(k.q);'),
  boxed('twice in one expression', 's = k.q[0].v + rest(k, k.q) * k.q[0].v + rest(k, k.q);'),
];

describe('a write of the caller’s object, and the value JavaScript gives (#2814)', () => {
  describe.each([
    ['an array method on the parameter of', receivers],
    ['a method handed', calls],
    ['an array method on a local:', arrays],
    ['an array method on a parameter:', onAParameter],
    ['the object of', objects],
    ['a parameter assigned in', assigned],
    ['a function held as a value:', held],
    ['an object and a part of it handed to a function', parts],
  ] as const)('%s', (_, cases) => {
    it.each(cases)('%s', async (_name, declarations, body) => {
      const source = program(declarations, body);
      bothTake(`"use typeshade";\n${source}${ENTRIES}`);
      expect(await onTheCpu(source)).toBe(inJavaScript(source));
    });
  });
});
