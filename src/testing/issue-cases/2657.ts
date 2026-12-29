import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class P { x: f32 = 1.; }
function m(ps: array<P, 2>, mk: (p: P) => P): array<P, 2> { return ps.map((p) => mk(p)); }
export function f(): f32 {
  const ps: array<P, 2> = [new P(), new P()];
  const a = m(ps, (p) => p);
  a[0].x = 5.;
  return a[0].x + ps[0].x;
}
`,
      call: { fn: 'f', args: [] },
      want: 10,
      now: { value: [6] },
    },
  },
} satisfies IssueCase;
