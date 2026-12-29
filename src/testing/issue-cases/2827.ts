import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class R { v: f32 = 1.; g(): f32 { return 1.; } }
class A extends R { B_c: f32 = 2.; g(): f32 { return this.B_c; } }
class A_B extends R { c: f32 = 3.; g(): f32 { return this.c; } }
function p(k: i32): R { if (k > 0) { return new A(); } return new A_B(); }
export function h(x: f32): f32 { return p(1).g() + p(-1).g() * 10.; }
`,
      call: { fn: 'h', args: [0] },
      want: 32,
    },
    fieldOfTheBase: {
      source: `"use typeshade";
class R { A_c: f32 = 9.; g(): f32 { return this.A_c; } }
class A extends R { c: f32 = 2.; g(): f32 { return this.c * 100. + this.A_c; } }
class Q extends R { }
function p(k: i32): R { if (k > 0) { return new A(); } return new Q(); }
export function h(x: f32): f32 { return p(1).g() + p(-1).g() * 1000.; }`,
      call: { fn: 'h', args: [1] },
      want: 9209,
    },
  },
} satisfies IssueCase;
