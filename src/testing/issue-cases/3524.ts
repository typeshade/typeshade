import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
let G = 1.;
function w(): f32 { G += 5.; return G; }
class C { s: f32 = w(); r: f32; constructor(q: f32 = G) { this.r = q; } }
export function h(x: f32): f32 { const c = new C(); return c.s + c.r * 10.; }
`,
      call: { fn: 'h', args: [5] },
      want: 66,
      now: { value: [16] },
    },
  },
} satisfies IssueCase;
