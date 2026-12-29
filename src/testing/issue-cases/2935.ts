import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
let n: f32 = 0.;
let s: f32 = 0.;
function note(id: f32): void { n += 1.; s = s * 10. + id; }
class Q { x: f32 = 1.; go(a: f32): f32 { this.x += a; return this.x; } }
export function t(): f32 {
  let r: f32 = 0.;
  let q: Q | undefined = new Q();
  if (q !== undefined) { r += q.go(1.); }
  return r;
}
`,
      call: { fn: 't', args: [] },
      want: 2,
      now: { compiler: ['typeshade TS8015'], editor: [] },
    },
  },
} satisfies IssueCase;
