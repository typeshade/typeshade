import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class A { s: f32 = 1.; rd(z: f32): f32 { return this.s * 10. + z; } }
class B { a: A = new A(); pick(z: f32): A { this.a.s += z; return this.a; } }
export function t(): f32 { const b = new B(); return b.pick(1.).rd(b.pick(2.).s); }
`,
      call: { fn: 't', args: [] },
      want: 44,
    },
  },
} satisfies IssueCase;
