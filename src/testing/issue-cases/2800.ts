import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class P { x: f32 = 1.; y: f32 = 2.; }
function k(p: P): f32 { if (p.y > 9.) { p = new P(); return 0.; } p.x += 1.; return p.x; }
export function f(): f32 { const p = new P(); return k(p) * 10. + p.x; }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
