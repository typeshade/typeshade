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

const inJavaScript = (source: string): number => {
  const erased = new Bun.Transpiler({ loader: 'ts' }).transformSync(source);
  const run = new Function('f32', `${erased}\nreturn run();`) as (f32: unknown) => number;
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

describe('a write of the caller’s object, and the value JavaScript gives (#2814)', () => {
  describe.each([
    ['an array method on the parameter of', receivers],
    ['a method handed', calls],
    ['an array method on a local:', arrays],
    ['an array method on a parameter:', onAParameter],
    ['the object of', objects],
    ['a parameter assigned in', assigned],
  ] as const)('%s', (_, cases) => {
    it.each(cases)('%s', async (_name, declarations, body) => {
      const source = program(declarations, body);
      bothTake(`"use typeshade";\n${source}${ENTRIES}`);
      expect(await onTheCpu(source)).toBe(inJavaScript(source));
    });
  });
});
