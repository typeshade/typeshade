import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { agreesWithTypeScript, fragmentProgram } from '../../../testing/typescript-value.js';

const DECLARED = `class A { v: f32 = 1.; }
class Box { q: array<A, 2> = [new A(), new A()]; }
let n = 0.;
let seen = 0.;
let ix = 0;
class Two { x: A = new A(); y: A = new A(); }
function field(b: Two): A { if (n > 1.) { return b.y; } return b.x; }
function element(q: array<A, 2>): A { if (n > 1.) { return q[1]; } return q[0]; }
function either(q: array<A, 2>, i: i32, j: i32): A { if (n > 1.) { return q[j]; } return q[i]; }
function firstOf(q: array<A, 2>): A { return same(q)[0]; }
function zero(q: array<A, 2>): A { return q[0]; }
function nought(q: array<A, 2>): A { return q[0]; }
function byHeld(q: array<A, 2>): A { let g: (q: array<A, 2>) => A = zero; if (n > 3.) { g = nought; } return g(q); }
function left(a: A, b: A): A { return a; }
function right(a: A, b: A): A { return b; }
function side(a: A, b: A): A { let g: (a: A, b: A) => A = right; if (n > 3.) { g = left; } return g(a, b); }
function writeAt(q: array<A, 2>, i: i32): f32 { q[i].v = 8.; return 1.; }
function lifted(q: array<A, 2>, i: i32): A { const g = (k: i32): A => { i += k; return q[i]; }; return g(1); }
class Inner { z: array<Box, 2> = [new Box(), new Box()]; }
class Outer { d: Inner = new Inner(); }
class Pair { t: array<Outer, 2> = [new Outer(), new Outer()]; }
class Far { u: array<Pair, 2> = [new Pair(), new Pair()]; }
function five(t: Outer, i: i32): A { return t.d.z[1].q[i]; }
function nine(x: Far): A { return x.u[1].t[1].d.z[1].q[0]; }
function through(a: A, k: f32): A { return a; }
function kept(q: array<A, 2>, k: f32): array<A, 2> { return q; }
function renew(b: Box): f32 { b.q = [new A(), new A()]; return 1.; }
function next(): i32 { ix += 1; return ix - 1; }
function read(a: A, i: f32): f32 { return a.v; }
function readMaybe(a: A | undefined, i: f32): f32 { return a === undefined ? 0. : a.v; }
function write(a: A): f32 { a.v = 8.; return 1.; }
function put(q: array<A, 2>): f32 { q[0] = new A(); q[0].v = 5.; return 1.; }
function same(q: array<A, 2>): array<A, 2> { return q; }
function one(a: A): A { return a; }
function also(a: A): A { return a; }
function at(q: array<A, 2>, i: i32): A { return q[i]; }
function atNext(q: array<A, 2>, i: i32): A { return q[i + 1]; }
function atMoved(q: array<A, 2>, i: i32): A { let j = i; j += 1; return q[j]; }
function atClosure(q: array<A, 2>, i: i32): A { const c = (): void => { i += 1; }; c(); return q[i]; }
function atSet(q: array<A, 2>, i: i32): A { i = 1 - i; return q[i]; }
function atVia(q: array<A, 2>, k: i32): A { return at(q, k); }
function inBox(b: Box, i: i32): A { return b.q[i]; }
function maybe(q: array<A, 2>): array<A, 2> | undefined { if (n > 4.) { return undefined; } return q; }
function up(a: A, k: f32): f32 { a.v += k; return a.v; }
function second(q: array<A, 2>): A { return q[1]; }
function counted(q: array<A, 2>, i: i32): A { seen += 1.; return q[i]; }
function again(q: array<A, 2>, i: i32, d: i32): A { if (d < 1) { return q[i]; } return at(q, i); }
`;

const TWO = 'const q: array<A, 2> = [new A(), new A()]; q[1].v = 2.;';

const ELEMENTS: readonly (readonly [string, string])[] = [
  ['an element of the array that a call gives back', 'return read(same(q)[0], write(q[0]));'],
  ['the element that a later argument does not write', 'return read(same(q)[1], write(q[0]));'],
  [
    'an element of the array that two calls give back',
    'return read(same(same(q))[0], write(q[0]));',
  ],
  ['the element at an index that the caller gives', 'return read(at(q, 1), write(q[1]));'],
  ['the other element at an index that the caller gives', 'return read(at(q, 1), write(q[0]));'],
  ['the element that a function names', 'return read(second(q), write(q[1]));'],
  ['the index through two functions', 'return read(atVia(q, 1), write(q[1]));'],
  [
    'the element through a function that gives back an object',
    'return read(one(at(q, 0)), write(q[0]));',
  ],
  ['a call that also counts', 'return read(counted(q, 0), write(q[0])) * 10. + seen;'],
  ['a function with two returns', 'return read(again(q, 0, 0), write(q[0]));'],
  ['an element that a later argument replaces', 'return read(at(q, 0), put(q)) * 10. + q[0].v;'],
  [
    'the test of a loop',
    'let c = 0.; while (read(at(q, 0), up(q[0], 1.)) < 4. && c < 9.) { c += 1.; } return c * 10. + q[0].v;',
  ],
  [
    'an index that the caller holds in a variable',
    'let i = 0; if (n > 1.) { i = 1; } return read(same(q)[i], write(q[0]));',
  ],
  [
    'each element of a loop',
    'let s = 0.; for (let i = 0; i < 2; i++) { s += read(at(q, i), write(q[i])); } return s;',
  ],
  [
    'one element of a loop',
    'let s = 0.; for (let i = 0; i < 2; i++) { s += read(at(q, i), write(q[0])); } return s;',
  ],
  [
    'an element beside one that an inner argument replaces',
    'return read(through(q[1], put(q)), write(q[1]));',
  ],
  [
    'an element from before an inner argument replaces it',
    'return read(through(q[0], put(q)), write(q[0])) * 10. + q[0].v;',
  ],
  ['one of two indices that the caller gives alike', 'return read(either(q, 1, 1), write(q[0]));'],
  ['an element through two functions', 'return read(firstOf(q), write(q[0]));'],
  ['an element that a held choice in the function gives', 'return read(byHeld(q), write(q[0]));'],
];

const OBJECTS: readonly (readonly [string, string])[] = [
  ['an element of a field', 'const b = new Box(); return read(inBox(b, 0), write(b.q[0]));'],
  [
    'an element of a field of an element',
    'const z: array<Box, 2> = [new Box(), new Box()]; return read(inBox(z[1], 0), write(z[1].q[0])) + read(inBox(z[0], 0), write(z[1].q[1])) * 10.;',
  ],
  [
    'a held choice that gives back another object',
    'const a = new A(); const b = new A(); let g: (a: A) => A = one; if (n > 3.) { g = also; } return read(g(b), write(a));',
  ],
  [
    'an element five steps away',
    'const t = new Outer(); return read(five(t, 0), write(t.d.z[1].q[0]));',
  ],
  [
    'an element nine steps away that no argument writes',
    'const x = new Far(); return read(nine(x), write(x.u[0].t[1].d.z[1].q[0]));',
  ],
];

const UNSURE: readonly (readonly [string, string, string])[] = [
  [
    'at an index that the function computes',
    'read(atNext(q, 0), write(q[1]))',
    'const q: array<A, 2> = [new A(), new A()]; q[1].v = 2.;',
  ],
  [
    'at a local index',
    'read(atMoved(q, 0), write(q[1]))',
    'const q: array<A, 2> = [new A(), new A()]; q[1].v = 2.;',
  ],
  [
    'at an index that a closure changes',
    'read(atClosure(q, 0), write(q[1]))',
    'const q: array<A, 2> = [new A(), new A()]; q[1].v = 2.;',
  ],
  [
    'at an index that the function assigns',
    'read(atSet(q, 0), write(q[1]))',
    'const q: array<A, 2> = [new A(), new A()]; q[1].v = 2.;',
  ],
  [
    'from one arm of a conditional',
    'read((n > 1. ? same(p) : same(q))[0], write(q[0]))',
    'const q: array<A, 2> = [new A(), new A()]; q[1].v = 2.; const p: array<A, 2> = [new A(), new A()];',
  ],
  [
    'from an array that may be absent',
    'readMaybe(maybe(q)?.[0], write(q[0]))',
    'const q: array<A, 2> = [new A(), new A()]; q[1].v = 2.;',
  ],
  [
    'from a held choice of functions',
    'read(g(a), write(a))',
    'const a = new A(); let g: (a: A) => A = one; if (n > 3.) { g = also; }',
  ],
  ['at an index that a later argument changes', 'read(at(q, ix), write(q[next()]))', TWO],
  [
    'of a call that an inner argument replaces',
    'read(through(same(q)[0], put(q)), write(q[0]))',
    TWO,
  ],
  [
    'of an array that an inner argument replaces',
    'read(kept(b.q, renew(b))[0], write(b.q[0]))',
    'const b = new Box();',
  ],
  ['nine steps away', 'read(nine(x), write(x.u[1].t[1].d.z[1].q[0]))', 'const x = new Far();'],
  ['that is one of two fields', 'read(field(b), write(b.x))', 'const b = new Two();'],
  ['that is one of two elements', 'read(element(q), write(q[0]))', TWO],
  ['at one of two indices', 'read(either(q, 0, 1), write(q[0]))', TWO],
  [
    'that the first held function gives',
    'read(side(a, b), write(b))',
    'const a = new A(); const b = new A();',
  ],
  [
    'that the last held function gives',
    'read(side(a, b), write(a))',
    'const a = new A(); const b = new A();',
  ],
  ['at an index that a closure of the function changes', 'read(lifted(q, 0), write(q[1]))', TWO],
  [
    'at an index that one arm of a later argument changes',
    'read(at(q, ix), writeAt(q, n < 1. ? next() : 0))',
    TWO,
  ],
];

const unsure = (call: string): string =>
  `"${call}" passes an object, and a later argument may write into it. Which object it is ` +
  'depends on the run, so the function reads a copy from before that write, which is not ' +
  'supported yet. To read what the later argument wrote, take that argument in a const on a line ' +
  'of its own first. To read the object as it was, pass a copy of it.';

describe('an object that a call finds in an array is the object itself (#3514)', () => {
  for (const [label, body] of ELEMENTS)
    it(`shows what a later argument writes: ${label}`, () => {
      agreesWithTypeScript(`${TWO} ${body}`, DECLARED);
    });

  for (const [label, body] of OBJECTS)
    it(`shows what a later argument writes: ${label}`, () => {
      agreesWithTypeScript(body, DECLARED);
    });

  for (const [label, call, before] of UNSURE)
    it(`refuses an object ${label}, which a later argument may write`, () => {
      bothRefuse(fragmentProgram(`${before} return ${call};`, DECLARED), 'TS8099', unsure(call));
    });
});
