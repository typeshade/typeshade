import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    functionField: {
      source: `"use typeshade";
class Q {
  k: array<f32, 2> = [3., 4.];
  set = (x: f32): Q => { this.k[0] = x; return this; };
}
export function f(x: f32): f32 {
  const p = new Q();
  const s = p.set(5.);
  p.set(9.);
  return s.k[0];
}`,
      call: { fn: 'f', args: [1] },
      want: 9,
      now: { value: [5] },
    },
    abstractMethod: {
      source: `"use typeshade";
abstract class A {
  k: array<f32, 2> = [1., 2.];
  abstract me(): A;
  go(): f32 { const s = this.me(); this.k[0] = 7.; return s.k[0]; }
}
class B extends A { n: f32 = 0.; me(): B { return this; } }
export function f(x: f32): f32 {
  const b = new B();
  return b.go();
}`,
      call: { fn: 'f', args: [1] },
      want: 7,
      now: { value: [1] },
    },
    abstractMethodAndAReplacedField: {
      source: `"use typeshade";
abstract class A {
  k: array<f32, 2> = [1., 2.];
  abstract me(): A;
  go(): f32 { const s = this.me(); this.k = [8., 9.]; return s.k[0]; }
}
class B extends A { n: f32 = 0.; me(): B { this.k[1] = 5.; return this; } }
export function f(x: f32): f32 {
  const b = new B();
  return b.go();
}`,
      call: { fn: 'f', args: [1] },
      want: 8,
      now: { value: [1] },
    },
  },
} satisfies IssueCase;
