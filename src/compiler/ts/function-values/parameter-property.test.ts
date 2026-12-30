import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { agreesWithTypeScript } from '../../../testing/typescript-value.js';
import { TS_CODES } from '../codes.js';

// Verifies: Rule 8.17

const DECLARED = `interface P { k: f32 }
type T = (q: f32) => f32;
let n = 0.;
function half(q: f32): f32 { return q * 0.5; }
function twice(q: f32): f32 { return q * 2.; }
function made(q: f32): P { return { k: q * 3. }; }
function count(): void { n += 1.; }
class A { constructor(readonly w: T) {} t(q: f32): f32 { return this.w(q); } }
class Below extends A { v: f32 = 1.; }
class Plain { m: f32 = 7.; }
class After extends Plain { x: f32; constructor(readonly w: T) { super(); this.x = this.w(1.); } t(q: f32): f32 { return this.w(q) * 10. + this.x + this.m; } }
class Two { m: f32 = 7.; constructor(public a: f32, private w: T, readonly z: T, public b: f32) {} t(): f32 { return this.w(this.a) * 100. + this.z(this.b) + this.m; } }
class Reads { x: f32; constructor(readonly w: T) { this.x = this.w(4.); } }
class Obj { constructor(readonly w: (q: f32) => P) {} t(): f32 { return this.w(2.).k; } }
class Run { constructor(readonly w: () => void) {} t(): void { this.w(); } }
`;

const FORMS: readonly (readonly [string, string])[] = [
  ['a function', 'return new A(twice).t(3.);'],
  ['two functions', 'return new A(twice).t(3.) * 10. + new A(half).t(3.);'],
  ['an arrow function', 'return new A((q) => q + 1.).t(3.);'],
  ['an arrow function that captures', 'const c = 5.; return new A((q) => q + c).t(3.);'],
  [
    'a variable',
    'let h: T = twice; const a = new A(h); h = half; return a.t(3.) * 10. + new A(h).t(3.);',
  ],
  ['a choice', 'const a = new A(half(8.) > 5. ? half : twice); return a.t(3.);'],
  [
    'a call from outside the class',
    'const a = new A(twice); const b = new A(half); return a.w(3.) * 10. + b.w(3.);',
  ],
  ['a class below', 'return new Below(twice).t(3.) * 10. + new Below(half).v;'],
  ['a class below with its own', 'return new After(twice).t(3.);'],
  [
    'an arrow function with a variable that changes',
    'let c = 5.; const a = new A((q) => q + c); c = 6.; return a.t(1.);',
  ],
  [
    'a local function that captures',
    'const c = 5.; const g = (q: f32): f32 => q + c; return new A(g).t(1.);',
  ],
  ['two properties among others', 'return new Two(1., twice, half, 4.).t();'],
  ['a read in the constructor', 'return new Reads(half).x;'],
  ['a function that gives an object', 'return new Obj(made).t();'],
  ['a function that returns nothing', 'const r = new Run(count); r.t(); r.t(); return n;'],
];

describe('a parameter property that holds a function', () => {
  it.each(FORMS)('keeps %s (#2959)', (_, body) => {
    agreesWithTypeScript(body, DECLARED);
  });

  it.each([
    ['a parameter property', 'constructor(public w: T) { this.k = w(3.); }'],
    ['a store in the body', 'w: T; constructor(w: T) { this.w = w; this.k = w(3.); }'],
  ])('refuses a function that reads "this", given to %s', (_, ctor) => {
    bothRefuse(
      `"use typeshade";
type T = (q: f32) => f32;
class A { k: f32 = 0.; ${ctor} }
class H { m: f32 = 2.; r(): f32 { return new A((q) => q + this.m).k; } }
export function f(): f32 { return new H().r(); }
`,
      TS_CODES.UNSUPPORTED,
      [
        `"w" is a function value, and it reads "this", an object that a function value would hold ` +
          `by reference: that is not supported yet (change 0162, deviation D5: the cell of a ` +
          `by-reference capture). Pass "this" as an argument, or call "w" where its value is needed.`,
      ],
    );
  });
});
