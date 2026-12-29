import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
interface P { a: f32; b: f32; }
let m: P = { a: 1., b: 2. };
function f(): f32 { m = { a: 80., b: 1. }; return 2.; }
export function e(x: f32): f32 {
  m = { a: 1., b: 2. };
  const q = m;
  const r = f();
  return q.a * 10. + r;
}`,
      call: { fn: 'e', args: [0] },
      want: 12,
      now: { value: [802] },
    },
  },
} satisfies IssueCase;
