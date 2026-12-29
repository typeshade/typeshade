import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class B { v: f32 = 1.; m(): f32 { return 2.; } }
class A extends B {
  m(): f32 { return super.m() * 10.; }
  super_B_m(): f32 { return 5.; }
}
export function h(x: f32): f32 { const a = new A(); return a.m() + a.super_B_m() * 100.; }
`,
      call: { fn: 'h', args: [0] },
      want: 520,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
  },
} satisfies IssueCase;
