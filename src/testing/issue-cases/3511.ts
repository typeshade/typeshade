import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function ap(g: (a: f32) => f32): f32 { return g(2.); }
class A { v: f32 = 0.; m(): f32 { return 1.; } }
class B extends A { m(a: f32 = 6.): f32 { return a; } }
function pick(k: f32): A { if (k > 2.) { return new B(); } return new A(); }
export function t(x: f32): f32 { return ap(pick(x).m); }`,
      call: { fn: 't', args: [3] },
      want: 2,
      now: { value: [6] },
    },
  },
} satisfies IssueCase;
