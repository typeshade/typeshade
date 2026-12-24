import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake, NO_LIBRARY_WARNING } from '../../../testing/both-halves.js';

const program = (e: string): string => `"use typeshade";
class C {
  k: f32 = 1.;
  s(q: f32): f32 { this.k = 8.; return q; }
  w(q: f32): f32 { return q + this.k; }
  me(): this { return this; }
}
class B {
  b: f32 = 5.;
  c: C = new C();
  s(q: f32): f32 { this.b = 2.; this.c.k = 8.; return q; }
  w(q: f32): f32 { return q + this.b; }
  me(): this { this.b = 4.; return this; }
  same(): this { return this; }
  get self(): this { return this; }
  other(): B { const z = this; return z; }
  part(): C { this.b += 1.; return this.c; }
  copy(): B { const n = new B(); n.b = this.b; return n; }
  two(q: B, r: f32): f32 { return q.b * 10. + this.b + r; }
}
function id(o: B): B { return o; }
function pick(a: B, b: B, x: f32): B { if (x > 1.) { return a; } return b; }
function again(a: B, n: i32): B { if (n > 0) { return again(a, n - 1); } return a; }
function swap(a: B, b: B, n: i32): B { if (n > 0) { return swap(b, a, n - 1); } return a; }
function renew(a: B, n: i32): B { if (n > 0) { return renew(new B(), n - 1); } return a; }
let held: B;
function ofModule(): B { return held; }
function writeHeld(q: f32): f32 { held.b = 3.; return q; }
function f(o: B, q: f32): f32 { return o.b + q; }
export function t(x: f32): f32 {
  const o = new B();
  const p = new B();
  held = new B();
  return ${e} + o.b * 100. + p.b * 1000.;
}`;

describe('an object that a call gives back, beside an argument that writes it', () => {
  it.each([
    ['o.me().w(o.s(1.))', 5203],
    ['o.same().w(o.s(1.))', 5203],
    ['o.me().same().w(o.s(1.))', 5203],
    ['o.self.w(o.s(1.))', 5203],
    ['o.other().w(o.s(1.))', 5203],
    ['id(o.me()).w(o.s(1.))', 5203],
    ['f(id(o), o.s(1.))', 5203],
    ['o.two(o.me(), o.s(1.))', 5223],
    ['o.c.me().w(o.c.s(1.))', 5509],
    ['o.part().w(o.s(1.))', 5209],
    ['o.me().c.w(o.s(1.))', 5209],
    ['o.copy().w(o.s(1.))', 5206],
    ['o.me().w(o.me().w(o.s(1.)))', 5205],
    ['(x > 9. ? o.me().w(o.s(1.)) : 0.)', 5500],
    ['pick(o, p, x).w(1.)', 5506],
    ['again(o, 3).w(o.s(1.))', 5203],
    ['swap(o, p, 1).w(1.)', 5506],
    ['ofModule().w(writeHeld(1.))', 5504],
  ])('is the object itself: %s', (e, value) => {
    expect(
      bothTake(program(e), { allowedWarnings: [NO_LIBRARY_WARNING] }).result.eval('t', [2]),
    ).toBe(value);
  });

  it.each([
    ['swap(o, p, 1).w(o.s(1.))'],
    ['renew(o, 1).w(o.s(1.))'],
    ['pick(o, p, x).w(o.s(1.))'],
    ['f(x > 1. ? id(o) : id(p), o.s(1.))'],
  ])('is refused where the run decides which object it is: %s', (e) => {
    bothRefuse(
      program(e),
      'TS8099',
      `"${e}" passes an object, and a later argument may write into it. Which object it is ` +
        `depends on the run, so the function reads a copy from before that write, which is not ` +
        `supported yet. To read what the later argument wrote, take that argument in a const ` +
        `on a line of its own first. To read the object as it was, pass a copy of it.`,
    );
  });

  it('reads a long chain of functions that each return in several places once', () => {
    const chain = Array.from(
      { length: 24 },
      (_, i) =>
        `function g${String(i + 1)}(a: V, x: f32): V { if (x > 1.) { return g${String(i)}(a, x); } return g${String(i)}(a, x); }`,
    );
    const source = `"use typeshade";
class V { b: f32 = 5.; s(q: f32): f32 { this.b = 2.; return q; } w(q: f32): f32 { return q + this.b; } }
function g0(a: V, x: f32): V { return a; }
${chain.join('\n')}
export function t(x: f32): f32 { const o = new V(); return g24(o, x).w(o.s(x)); }`;
    expect(bothTake(source).result.eval('t', [2])).toBe(4);
  });
});

describe('a module variable that a call gives back under a hidden name (#3222)', () => {
  const hidden = (body: string, call: string): string => `"use typeshade";
class B {
  b: f32 = 5.;
  s(q: f32): f32 { this.b = q; return q; }
  w(q: f32): f32 { return q + this.b; }
}
let G: B;
function wg(q: f32): f32 { G.b = 1.; return q; }
function rp(q: f32): f32 { G = new B(); G.b = 9.; return q; }
function gg(): B { return G; }
${body}
export function t(x: f32): f32 { G = new B(); return ${call}; }`;

  it('is refused where an argument writes the variable', () => {
    const says = (call: string): string =>
      `"${call}" passes an object, and a later argument may write into it. Which object it is ` +
      `depends on the run, so the function reads a copy from before that write, which is not ` +
      `supported yet. To read what the later argument wrote, take that argument in a const on a ` +
      `line of its own first. To read the object as it was, pass a copy of it.`;
    for (const call of ['gg().w(wg(G.s(2.)))', 'gg().w(wg(2.))'])
      bothRefuse(
        hidden(`function u(G: B): f32 { return ${call} + G.b; }`, 'u(new B())'),
        'TS8099',
        says(call),
      );
  });

  it('is taken where no argument does', () => {
    for (const [body, call, want] of [
      ['function u(G: B): f32 { return gg().w(G.s(2.)) + G.b; }', 'u(new B())', 9],
      ['function u(G: B): f32 { return gg().w(G.b) + G.b; }', 'u(new B())', 15],
      ['function u(H: B): f32 { return gg().w(wg(2.)) + H.b; }', 'u(new B())', 8],
      ['function u(G: f32): f32 { return gg().w(rp(G)); }', 'u(x)', 7],
    ] as const)
      expect(bothTake(hidden(body, call)).result.eval('t', [2])).toBe(want);
  });
});
