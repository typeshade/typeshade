// Verifies: Rule 7.9, Rule 8.17 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import {
  agreesWithTypeScript,
  fragmentProgram,
  takesAsTypeScript,
} from '../../../testing/typescript-value.js';

const GIVES = `let n: f32 = 0.;
function g(z: f32): f32 { n = (n * 7. + z) % 997.; return z; }
function dbl(z: f32): f32 { return z * 2.; }
function mk(z: f32): (a: f32) => f32 { return n > 5. ? (a: f32): f32 => a + z : (a: f32): f32 => a * z; }
function drop(z: f32): (a: f32) => f32 { g(z); return dbl; }
function two(z: f32, w: f32): (a: f32) => f32 { return n > 5. ? (a: f32): f32 => a + z - w : (a: f32): f32 => a * z * w; }
function put(z: f32): (a: f32) => void { return n > 5. ? (a: f32): void => { n += a + z; } : (a: f32): void => { n -= a * z; }; }
function sum(z: f32): (a?: f32, b?: f32) => f32 { return n > 5. ? (a?: f32): f32 => (a ?? 4.) + z : (a?: f32, b?: f32): f32 => (a ?? 3.) * z - (b ?? 2.); }
class C { v: f32 = mk(g(8.))(7.); get w(): f32 { return mk(g(3.))(this.v); } m(a: f32 = mk(g(9.))(7.)): f32 { return a + this.v; } }
class H { mk(z: f32): (a: f32) => f32 { return n > 5. ? (a: f32): f32 => a + z : (a: f32): f32 => a * z; } }
function dflt(a: f32, b: f32 = mk(g(8.))(7.)): f32 { return a + b; }
`;

const LIST = `let k: f32 = 0.;
const inc = (): f32 => { k += 1.; return k; };
const dec = (): f32 => { k += 10.; return k; };
const fs1 = [inc, dec];
let i: u32 = 0;
const ix = (): u32 => { i += 1; return i % 2; };
`;

const ONCE: readonly (readonly [string, string])[] = [
  ['a call', 'const r = mk(g(8.))(7.); return n * 100. + r;'],
  ['two captured values', 'const r = two(g(8.), g(2.))(7.); return n * 100. + r;'],
  ['an argument that writes', 'const r = mk(g(8.))(g(3.)); return n * 100. + r;'],
  ['a function that captures nothing', 'const r = drop(8.)(7.); return n * 100. + r;'],
  ['a statement', 'mk(g(8.))(g(3.)); return n;'],
  ['a statement of a void function', 'put(g(8.))(g(3.)); return n;'],
  ['a call in a call', 'const r = mk(mk(g(8.))(g(2.)))(mk(g(1.))(g(4.))); return n * 100. + r;'],
  ['a member', 'const h = new H(); const r = h.mk(g(8.))(7.); return n * 100. + r;'],
  [
    'operands on both sides',
    'n = 1.; const r = n + mk(g(8.))(7.) * n - g(2.); return n * 100. + r;',
  ],
  ['the arm of a ?: that runs', 'const r = n < 1. ? mk(g(8.))(7.) : g(1.); return n * 100. + r;'],
  [
    'the arm of a ?: that does not run',
    'const r = n > 1. ? mk(g(8.))(7.) : g(1.); return n * 100. + r;',
  ],
  ['a callee with a ?:', 'const r = (n < 1. ? mk(g(8.)) : mk(g(2.)))(g(7.)); return n * 100. + r;'],
  [
    'the right side of &&',
    'const r = n > 1. && mk(g(8.))(7.) > 3.; return n * 100. + (r ? 1. : 0.);',
  ],
  [
    'an else if',
    'let r = 0.; if (n > 1.) { r = 1.; } else if (mk(g(8.))(7.) > 3.) { r = 2.; } return n * 100. + r;',
  ],
  [
    'the start of a for',
    'let r = 0.; for (let i = mk(g(8.))(7.); i < 20.; i += 1.) { r += 1.; } return n * 100. + r;',
  ],
  [
    'the integer start of a for',
    'const c1 = (): i32 => { n += 1.; return 0; }; const c2 = (): i32 => 1; const h = n > 1. ? c1 : c2; let r = 0.; for (let i = h(); i < 3; i++) { r += f32(i); } return n * 100. + r;',
  ],
  ['a dropped argument', 'const r = sum(g(8.))(g(3.), g(4.)); return n * 100. + r;'],
  ['a default argument', 'const r = dflt(1.); return n * 100. + r;'],
  [
    'the default of a method, a getter and a field',
    'const c = new C(); const r = c.m() + c.w; return n * 10. + r;',
  ],
  ['a list', `${LIST}return fs1[ix()]() * 10. + f32(i);`],
  ['a list whose result is dropped', `${LIST}fs1[ix()](); return k * 10. + f32(i);`],
  [
    'a list in a field',
    `${LIST}const w: { fs: array<() => f32, 2> } = { fs: fs1 }; return w.fs[ix()]() * 10. + f32(i);`,
  ],
  ['a list element in a const', `${LIST}const h = fs1[ix()]; return h() * 10. + f32(i);`],
  [
    'the body of an arrow function',
    'const f1 = (q: f32): f32 => mk(g(q))(g(7.)); return f1(8.) + f1(2.) + n * 100.;',
  ],
  [
    'the body of a void arrow function',
    'const f1 = (q: f32): void => put(g(q))(g(7.)); f1(8.); f1(2.); return n;',
  ],
  [
    'arguments that are left out in such a body',
    'const f1 = (q: f32): f32 => sum(g(q))(undefined, g(2.)) + sum(g(q))(); return f1(8.) + n * 10.;',
  ],
  [
    'a callback with no result and one with a result',
    'const xs: array<f32, 2> = [1., 4.]; xs.forEach((q) => mk(g(q))(2.)); const r = xs.map((q) => mk(g(q))(2.)); return n * 100. + r[0] + r[1];',
  ],
  [
    'the body of a callback',
    'const xs: array<f32, 3> = [1., 2., 3.]; const r = xs.map((q) => mk(g(q + 7.))(q)); return n * 100. + r[0] + r[1] + r[2];',
  ],
];

describe('the expression that gives the called function runs once (issues 3044 and 3096)', () => {
  for (const [label, body] of ONCE)
    it(`${label}`, () => {
      agreesWithTypeScript(body, GIVES);
    });

  it('writes one call of the function and one of its argument', () => {
    const wgsl = agreesWithTypeScript('return mk(g(8.))(7.) + n;', GIVES).result.wgsl!;
    const body = wgsl.slice(wgsl.indexOf('fn f('));
    const text = body.slice(0, body.indexOf('\n}'));
    expect(text.match(/\bmk\(/g)).toHaveLength(1);
    expect(text.match(/\bg\(/g)).toHaveLength(1);
  });

  it('hands on an object that the called function writes', () => {
    const source = fragmentProgram(
      'const o = new V(); const f1 = (q: f32): f32 => mk(g(q))(o); return f1(8.) + f1(-2.) * 3. + o.v * 100. + n;',
      `class V { v: f32 = 1.; }
let n: f32 = 0.;
function g(z: f32): f32 { n = (n * 7. + z) % 997.; return z; }
function add(o: V): f32 { o.v += 2.; return o.v; }
function get(o: V): f32 { return o.v; }
function mk(z: f32): (o: V) => f32 { return z > 0. ? add : get; }
`,
    );
    takesAsTypeScript(source, 'f', [], 366);
  });

  it('refuses the call in the test of a loop, also when the function captures nothing', () => {
    bothRefuse(
      fragmentProgram('let k = 0.; while (drop(1.)(1.) < 4.) { k += 1.; } return k;', GIVES),
      'TS8006',
      'A while condition runs "drop(1.)" on every iteration, and a call that writes can stand ' +
        'there only as one side of the comparison. Compare the call alone against the bound, or ' +
        'call it into a let at the end of the body and compare that.',
    );
  });
});
