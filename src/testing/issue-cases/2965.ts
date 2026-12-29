import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
type F = (a: f32) => f32;
class P { a: f32 = 1.; b: f32 = 2.; }
export function t(x: f32): f32 {
  const q = new P(); let m = 0.; const xs: array<f32, 2> = [1., x];
  const h1 = (a: f32) => { q.a = q.a + a; return m; };
  let k: F = h1; m = x + 1.; if (x > 9.) { k = h1; }
  return k(1.) + h1(2.) + q.a * 10.;
}
`,
      call: { fn: 't', args: [0] },
      want: 42,
      now: { value: [41] },
    },
  },
} satisfies IssueCase;
