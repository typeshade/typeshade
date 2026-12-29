import { describe, it } from 'bun:test';
import { TS_CODES } from '../codes.js';
import { bothRefuse } from '../../../testing/both-halves.js';
import { agreesWithTypeScript, fragmentProgram } from '../../../testing/typescript-value.js';

// Verifies: Rule 8.25

const CLASSES = `class Cell { v: f32 = 0.; }
class Host {
  q: array<Cell, 2> = [new Cell(), new Cell()];
  bump(): void { this.q[0].v += 1.; }
  swap(): void { this.q[0] = new Cell(); }
  me(): Host { return this; }
}
function add(c: Cell): void { c.v += 1.; }
function put(p: array<Cell, 2>): void { p[0] = new Cell(); }
function handOn(p: array<Cell, 2>): void { put(p); }
function each(p: array<Cell, 2>): void { p.forEach(add); }
function same(p: array<Cell, 2>): array<Cell, 2> { return p; }
function direct(p: array<Cell, 2>): void { p[0].v += 1.; }
function build(p: array<Cell, 2>): void { const own = new Host(); own.bump(); p[0].v += own.q[0].v; }
`;

const NAMED = (call: string): string => `const h = new Host();
  const q = h.q;
  q[0].v = 3.;
  const c = q[0];
  ${call};
  return c.v * 10. + q[0].v;`;

const LOOPED = (call: string): string => `const q: array<Cell, 2> = [new Cell(), new Cell()];
  let r: f32 = 0.;
  for (const c of q) { ${call}; r = r * 10. + c.v; }
  return r;`;

const replaced = (name: string, place: string): string =>
  `"${name}" names "${place}", and this statement puts another object there while "${name}" is ` +
  `still used. That is not supported yet (change 0142, stage 2). Read what you need from ` +
  `"${name}" before this statement.`;

const LOOPS_OVER_THE_ARRAY =
  `This statement may put another object in "q" inside the loop that ` +
  `names its elements "c". A loop that must keep the array and the objects it found is not ` +
  `supported yet (change 0142, stage 2). Loop over the indexes, for (let i = 0; i < q.length; ` +
  `i++), and read q[i].`;

describe('a call while a name holds an element of its argument', () => {
  for (const call of ['each(q)', 'direct(q)', 'build(q)', 'each(same(q))', 'h.bump()'])
    it(`keeps the object of the name: ${call} writes only fields`, () => {
      agreesWithTypeScript(NAMED(call), CLASSES);
    });

  for (const call of ['each(q)', 'direct(q)', 'build(q)'])
    it(`keeps the elements of a loop: ${call} writes only fields`, () => {
      agreesWithTypeScript(LOOPED(call), CLASSES);
    });

  for (const [call, sentence] of [
    ['put(q)', replaced('c', 'q[0]')],
    ['handOn(q)', replaced('c', 'q[0]')],
    ['h.swap()', replaced('c', 'q[0]')],
    ['put(same(q))', replaced('c', 'q[0]')],
    ['put(same(same(q)))', replaced('c', 'q[0]')],
    ['handOn(same(q))', replaced('c', 'q[0]')],
    ['h.me().swap()', replaced('c', 'q[0]')],
  ] as const)
    it(`is refused where ${call} puts another object there`, () => {
      bothRefuse(fragmentProgram(NAMED(call), CLASSES), TS_CODES.UNSUPPORTED, [sentence]);
    });

  for (const call of ['put(q)', 'handOn(q)', 'put(same(q))', 'handOn(same(q))'])
    it(`is refused in a loop where ${call} puts another object there`, () => {
      bothRefuse(fragmentProgram(LOOPED(call), CLASSES), TS_CODES.UNSUPPORTED, [
        LOOPS_OVER_THE_ARRAY,
      ]);
    });

  for (const call of ['inner(q[0])', 'q.forEach(inner)', 'sameCups(q).forEach(inner)'])
    it(`is refused where ${call} puts another object in a field that has a name`, () => {
      bothRefuse(
        fragmentProgram(
          `const q: array<Cup, 2> = [new Cup(), new Cup()];
           const n = q[0].held;
           ${call};
           return n.w * 10. + q[0].held.w;`,
          `${CLASSES}class In { w: f32 = 0.; }
class Cup { held: In = new In(); }
function inner(c: Cup): void { c.held = new In(); c.held.w = 7.; }
function sameCups(p: array<Cup, 2>): array<Cup, 2> { return p; }
`,
        ),
        TS_CODES.UNSUPPORTED,
        [replaced('n', 'q[0].held')],
      );
    });
});

const RESET = `class In { w: f32 = 1.; }
class Cell { v: f32 = 2.; held: In = new In(); }
let ga: array<Cell, 2> = [{ v: 1., held: { w: 1. } }, { v: 1., held: { w: 1. } }];
class Host {
  q: array<Cell, 2> = [new Cell(), new Cell()];
  reset(): f32 { const c = this.q[0]; this.q.forEach(clear); return c.v; }
}
function clear(c: Cell): void { c.held = new In(); }
function clearAll(p: array<Cell, 2>): void { p.forEach(clear); }
function clearGlobal(): void { ga[0].held = new In(); }
function resetGlobal(): void { ga[0] = new Cell(); }
function local(p: array<Cell, 2>): void { const d = p[0]; d.held = new In(); }
function own(p: array<Cell, 2>): void { const d = new Cell(); d.held = new In(); p[0].v += d.v; }
function run(p: array<Cell, 2>, f: (c: Cell) => void): void { f(p[0]); }
function same(p: array<Cell, 2>): array<Cell, 2> { return p; }
`;
const ARRAY = 'const q: array<Cell, 2> = [new Cell(), new Cell()]; q[0].v = 9.; q[1].held.w = 7.; ';

describe('a call that replaces an object below the one that a name holds', () => {
  for (const [name, body] of [
    [
      'a function that resets a field of each element',
      'const c = q[0]; clearAll(q); return c.v + c.held.w;',
    ],
    [
      'the same in a loop',
      'let r: f32 = 0.; for (const c of q) { clearAll(same(q)); r = r * 10. + c.v; } return r;',
    ],
    ['a second name inside the function', 'const c = q[0]; local(q); return c.v + c.held.w;'],
    ['a new object inside the function', 'const n = q[0].held; own(q); return n.w + q[0].v;'],
    ['a function that is handed on', 'const c = q[0]; run(q, clear); return c.v;'],
    ['another element', 'const n = q[1].held; run(q, clear); return n.w;'],
    ['a module variable', 'const c = ga[0]; clearGlobal(); return c.v;'],
    ['the replaced object of a module variable', 'const c = ga[0]; resetGlobal(); return c.v;'],
    ['this', 'const h = new Host(); h.q[0].v = 5.; return h.reset();'],
  ] as const)
    it(`keeps the name: ${name}`, () => {
      agreesWithTypeScript(ARRAY + body, RESET);
    });

  for (const [name, body, sentence] of [
    [
      'a second name inside the function',
      'const n = q[0].held; local(q); return n.w;',
      replaced('n', 'q[0].held'),
    ],
    [
      'a function that is handed on',
      'const n = q[0].held; run(q, clear); return n.w;',
      replaced('n', 'q[0].held'),
    ],
    [
      'a module variable',
      'const c = ga[0]; ga[0].v = 4.; resetGlobal(); return c.v;',
      replaced('c', 'ga[0]'),
    ],
  ] as const)
    it(`is refused where the name names the replaced object: ${name}`, () => {
      bothRefuse(fragmentProgram(ARRAY + body, RESET), TS_CODES.UNSUPPORTED, [sentence]);
    });
});

const HALVES = `class In { w: f32 = 1.; }
class W {
  a: In = new In();
  q: f32 = 5.;
  get p(): f32 { return this.q; }
  set p(v: f32) { const t = new In(); t.w = v; this.a = t; }
  get y(): f32 { const t = new In(); t.w = 8.; this.a = t; return 1.; }
  set y(v: f32) { this.q = v; }
}
`;

describe('an accessor pair of which one half replaces an object', () => {
  for (const [half, use] of [
    ['a read beside a setter that replaces', 'const z = w.p; return n.w * 10. + z;'],
    ['a write beside a getter that replaces', 'w.y = 3.; return n.w * 10. + w.q;'],
  ] as const)
    it(`keeps the name: ${half}`, () => {
      agreesWithTypeScript(`const w = new W(); const n = w.a; ${use}`, HALVES);
    });

  for (const [half, use] of [
    ['the setter', 'w.p = 3.;'],
    ['the getter', 'const z = w.y;'],
    ['both, in a compound write', 'w.y += 3.;'],
  ] as const)
    it(`is refused where the half that runs replaces it: ${half}`, () => {
      const source = fragmentProgram(
        `const w = new W(); const n = w.a; ${use} return n.w;`,
        HALVES,
      );
      bothRefuse(source, TS_CODES.UNSUPPORTED, [replaced('n', 'w.a')]);
    });
});

const RUNS = `interface P { a: f32; b: f32; }
let m: P = { a: 1., b: 2. };
function renew(): f32 { m = { a: 80., b: 1. }; return 1.; }
class K { v: f32 = renew(); }
class L extends K { w: f32 = 2.; }
class O { k: K = new K(); }
class Later { run: () => f32 = () => renew(); k: f32 = 2.; }
class Now { run: () => f32 = () => renew(); k: f32 = this.run(); }
class G { get z(): f32 { return renew(); } get y(): f32 { return 2.; } }
function open({ z }: G): f32 { return z; }
`;

describe('a name of an object that code without a call of its own replaces', () => {
  for (const run of [
    'const k = new K();',
    'const k = new L();',
    'const k = new O();',
    'const k = new Now();',
    'const { z } = new G();',
    'const { z: e } = new G();',
    'const e = open(new G());',
    'const { y } = new G();',
  ])
    it(`keeps its object: ${run}`, () => {
      agreesWithTypeScript(`m = { a: 1., b: 2. }; const q = m; ${run} return q.a;`, RUNS);
    });

  for (const run of ['const k = new K();', 'const { z } = new G();'])
    it(`is refused where the name writes it: ${run}`, () => {
      bothRefuse(
        fragmentProgram(`const q = m; ${run} q.b = 5.; return q.a;`, RUNS),
        TS_CODES.UNSUPPORTED,
        replaced('q', 'm'),
      );
    });

  it('runs no function that a field initializer only makes', () => {
    agreesWithTypeScript(
      'm = { a: 1., b: 2. }; const q = m; const o = new Later(); q.a = 4.; return m.a + o.k;',
      RUNS,
    );
  });
});
