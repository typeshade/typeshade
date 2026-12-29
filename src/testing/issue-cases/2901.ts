import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function k(y: f32): f32 { return y; }
function ap(f: (p: f32) => f32, y: f32): f32 { const g = f; return g(y); }
export function h(x: f32): f32 {
  let D = x;
  D += 5.;
  const b = (z: f32): f32 => D;
  const w = x > 9. ? k : b;
  let s = w(1.);
  s += ap(b, 1.);
  return s;
}
`,
      call: { fn: 'h', args: [5] },
      want: 20,
      now: { value: [10] },
    },
  },
} satisfies IssueCase;
