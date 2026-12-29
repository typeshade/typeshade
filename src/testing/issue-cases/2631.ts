import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
let B: f32 = 5;
class C { s: f32 = B; r: f32; constructor(B: f32) { this.r = B; } }
export function t(x: f32, y: f32): f32 { B = 5; const c = new C(x); return c.s + c.r * 10; }
`,
      call: { fn: 't', args: [3, -1.5] },
      want: 35,
      now: { value: [33] },
    },
  },
} satisfies IssueCase;
