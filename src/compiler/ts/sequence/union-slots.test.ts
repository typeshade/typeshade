import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { agreesWithTypeScript, fragmentProgram } from '../../../testing/typescript-value.js';

const DECLARED = `interface A { kind: "a"; v: f32; }
interface B { kind: "b"; w: f32; }
interface C { kind: "c"; z: f32; }
interface P { k: f32; }
type S = A | B;
type Wide = A | B | C;
type Moved = C | A | B;
type Mixed = f32 | P;
type Values = f32 | boolean;
interface Holder { s: S; }
function first(s: S): f32 { return s.kind === "a" ? s.v : s.w; }
function read(s: S, i: f32): f32 { return s.kind === "a" ? s.v : s.w; }
function readWide(s: Wide, i: f32): f32 { return s.kind === "a" ? s.v : s.kind === "b" ? s.w : s.z; }
function readMixed(m: Mixed, i: f32): f32 { return typeof m === "number" ? m : m.k; }
function readValue(m: Values, i: f32): f32 { return typeof m === "number" ? m : m ? 5. : 0.; }
function readMore(m: f32 | boolean | P, i: f32): f32 { return typeof m === "number" ? m : -1.; }
function write(s: S): f32 { if (s.kind === "a") { s.v = 8.; } return 1.; }
function add(s: S, i: f32): f32 { if (s.kind === "a") { s.v = s.v + i; return s.v; } return 0.; }
function writeA(x: A): f32 { x.v = 8.; return 1.; }
function writeMixed(m: Mixed): f32 { if (typeof m !== "number") { m.k = 8.; } return 1.; }
function writeHeld(h: Holder): f32 { if (h.s.kind === "a") { h.s.v = 8.; } return 1.; }
function replaceHeld(h: Holder): f32 { h.s = { kind: "b", w: 5. }; return 1.; }
function same(s: S): S { return s; }
function sameWide(s: Wide): Wide { return s; }
function heldBy(h: Holder): S { return h.s; }
function pick(s: S, t: S, first: boolean): S { if (first) { return s; } return t; }
function readMoved(s: Moved, i: f32): f32 { return s.kind === "a" ? s.v : s.kind === "b" ? s.w * 100. : -1.; }
function readOptional(s: S | undefined, i: f32): f32 { return s === undefined ? 0. : first(s); }
function readP(p: P | undefined, i: f32): f32 { return p === undefined ? 0. : p.k; }
function writeP(p: P): f32 { p.k = 8.; return 1.; }
function maybe(p: P): P | undefined { return p; }
function widened(s: S): Wide { return s; }
function made(x: A): S { return x; }
function fresh(v: f32): S { return { kind: "a", v: v }; }
function madeAgain(x: A, i: f32): S { return made(x); }
function through(s: S): f32 { return read(s, write(s)); }
`;

const ONE = 'const a: S = { kind: "a", v: 1. };';
const TWO = `${ONE} const b: S = { kind: "b", w: 3. };`;
const LIST = 'const q: array<S, 2> = [{ kind: "a", v: 1. }, { kind: "b", w: 2. }];';
const MOVES = 'let i = 0; const next = (): f32 => { i = 1; const t = write(q[0]); return t; };';

const WRITTEN: readonly (readonly [string, string])[] = [
  ['a variable', `${ONE} return read(a, write(a));`],
  ['a parameter', `${ONE} return through(a);`],
  ['a variable that both functions write', `${ONE} return add(a, write(a)) * 10. + first(a);`],
  ['a field', 'const h: Holder = { s: { kind: "a", v: 1. } }; return read(h.s, writeHeld(h));'],
  ['an element', `${LIST} return read(q[0], write(q[0])) + first(q[1]) * 10.;`],
  ['an element whose index changes', `${LIST} ${MOVES} return read(q[i], next());`],
  ['an element read as a wider union', `${LIST} ${MOVES} return readWide(q[i], next());`],
  [
    'an element whose tag moves in a wider union',
    `${LIST} ${MOVES} return readMoved(q[i], next());`,
  ],
  ['an optional union', `${ONE} return readOptional(a, write(a));`],
  ['one arm of a conditional', `${TWO} return read(first(b) > 5. ? b : a, write(a));`],
  ['an arm read as a wider union', `${TWO} return readWide(first(b) > 5. ? b : a, write(a));`],
  ['a wider union', `${ONE} return readWide(a, write(a));`],
  ['the object that a call gives back', `${ONE} return read(same(a), write(a));`],
  ['the object that two calls give back', `${ONE} return read(same(same(a)), write(a));`],
  ['a wider union that a call gives back', `${ONE} return readWide(sameWide(a), write(a));`],
  [
    'the field that a call gives back',
    'const h: Holder = { s: { kind: "a", v: 1. } }; return read(heldBy(h), writeHeld(h));',
  ],
  ['a member', 'const x: A = { kind: "a", v: 1. }; return read(x, writeA(x)) * 10. + x.v;'],
  [
    'a member through a call',
    'const x: A = { kind: "a", v: 1. }; return read(same(x), writeA(x));',
  ],
  ['a number or an object', 'const m: Mixed = { k: 1. }; return readMixed(m, writeMixed(m));'],
  [
    'a function that a variable holds',
    `${ONE} let g: (s: S, i: f32) => f32 = read; if (first(a) > 5.) { g = add; } return g(a, write(a));`,
  ],
  [
    'a function held under a longer type',
    `${ONE} const g: (s: S, ...i: f32[]) => f32 = first; return g(a, write(a));`,
  ],
  [
    'the test of a loop',
    `${ONE} let c = 0.; while (read(a, add(a, 1.)) < 4. && c < 9.) { c += 1.; } return c * 10. + first(a);`,
  ],
];

const REPLACED: readonly (readonly [string, string])[] = [
  [
    'a variable',
    'let z: S = { kind: "a", v: 1. }; const put = (): f32 => { z = { kind: "b", w: 5. }; return 1.; }; return read(z, put()) * 10. + first(z);',
  ],
  [
    'a variable read as a wider union',
    'let z: S = { kind: "a", v: 1. }; const put = (): f32 => { z = { kind: "b", w: 5. }; return 1.; }; return readWide(z, put()) * 10. + first(z);',
  ],
  [
    'a field',
    'const h: Holder = { s: { kind: "a", v: 1. } }; return read(h.s, replaceHeld(h)) * 10. + first(h.s);',
  ],
  [
    'a union of values',
    'let m: Values = 1.; const put = (): f32 => { m = true; return 1.; }; return readValue(m, put()) * 10. + readValue(m, 0.);',
  ],
  [
    'a union of values read as one that can hold an object',
    'let m: Values = 1.; const put = (): f32 => { m = true; return 1.; }; return readMore(m, put()) * 10. + readValue(m, 0.);',
  ],
  [
    'a number read as a union',
    'let x = 1.; const put = (): f32 => { x = 5.; return 1.; }; return readMixed(x, put()) * 10. + x;',
  ],
];

const unsure = (call: string): string =>
  `"${call}" passes an object, and a later argument may write into it. Which object it is ` +
  'depends on the run, so the function reads a copy from before that write, which is not ' +
  'supported yet. To read what the later argument wrote, take that argument in a const on a line ' +
  'of its own first. To read the object as it was, pass a copy of it.';

describe('a union that holds an object is passed by reference (#3490)', () => {
  for (const [label, body] of WRITTEN)
    it(`shows what a later argument writes: ${label}`, () => {
      agreesWithTypeScript(body, DECLARED);
    });

  for (const [label, body] of REPLACED)
    it(`keeps the value from before a later argument replaces it: ${label}`, () => {
      agreesWithTypeScript(body, DECLARED);
    });

  it('takes a call that gives back a new object, whatever a later argument writes', () => {
    agreesWithTypeScript(
      `${ONE} return read(fresh(first(a)), write(a)) * 10. + first(a);`,
      DECLARED,
    );
  });

  it('takes a union built around an object that no later argument writes', () => {
    agreesWithTypeScript(
      'const x: A = { kind: "a", v: 1. }; const y: A = { kind: "a", v: 2. }; return read(made(x), writeA(y)) + y.v * 10.;',
      DECLARED,
    );
  });

  for (const [label, call, body] of [
    [
      'one of two objects',
      'read(pick(a, b, true), write(a))',
      `${TWO} return read(pick(a, b, true), write(a));`,
    ],
    [
      'a wider union of the object',
      'readWide(same(a), write(a))',
      `${ONE} return readWide(same(a), write(a));`,
    ],
    [
      'a wider union that it builds',
      'readWide(widened(a), write(a))',
      `${ONE} return readWide(widened(a), write(a));`,
    ],
    [
      'a union that it builds around the object',
      'read(made(x), writeA(x))',
      'const x: A = { kind: "a", v: 1. }; return read(made(x), writeA(x));',
    ],
    [
      'an object as an optional value',
      'readP(maybe(p), writeP(p))',
      'const p: P = { k: 1. }; return readP(maybe(p), writeP(p));',
    ],
    [
      'a union that another function builds',
      'read(madeAgain(x, 1.), writeA(x))',
      'const x: A = { kind: "a", v: 1. }; return read(madeAgain(x, 1.), writeA(x));',
    ],
    [
      'one arm of a conditional, read as a wider union',
      'readWide(first(b) > 5. ? b : same(a), write(a))',
      `${TWO} return readWide(first(b) > 5. ? b : same(a), write(a));`,
    ],
  ] as const)
    it(`refuses a call that gives back ${label}, which a later argument writes`, () => {
      bothRefuse(fragmentProgram(body, DECLARED), 'TS8099', unsure(call));
    });

  it('follows a call in a call once for each part that it gives back', () => {
    const narrowed = 'function parts(s: S): S { if (s.kind === "a") { return s; } return s; }\n';
    const depth = 40;
    const nested = 'parts('.repeat(depth) + 'a' + ')'.repeat(depth);
    bothRefuse(
      fragmentProgram(`${ONE} return read(${nested}, write(a));`, DECLARED + narrowed),
      'TS8099',
      unsure(`read(${nested}, write(a))`),
    );
  });
});
