import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class A { v: f32 = 1.; m(x: f32): f32 { return 0.; } q(): f32 { return this.v; } }
class B extends A { m(x: f32): f32 { this.v = x; return 1.; } }
function z(): f32 { let w: A = new B(); const r = w.m(3.); return w.q() * 10. + r; }
`,
      call: { fn: 'z', args: [] },
      want: 31,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
