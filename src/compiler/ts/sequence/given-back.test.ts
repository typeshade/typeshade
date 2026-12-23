import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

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
function f(o: B, q: f32): f32 { return o.b + q; }
export function t(x: f32): f32 {
  const o = new B();
  const p = new B();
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
  ])('is the object itself: %s', (e, value) => {
    expect(bothTake(program(e)).result.eval('t', [2])).toBe(value);
  });

  it.each([['pick(o, p, x).w(o.s(1.))'], ['f(x > 1. ? id(o) : id(p), o.s(1.))']])(
    'is refused where the run decides which object it is: %s',
    (e) => {
      bothRefuse(
        program(e),
        'TS8099',
        `"${e}" passes an object, and a later argument may write into it. Which object it is ` +
          `depends on the run, so the function reads a copy from before that write, which is not ` +
          `supported yet. To read what the later argument wrote, take that argument in a const ` +
          `on a line of its own first. To read the object as it was, pass a copy of it.`,
      );
    },
  );
});
