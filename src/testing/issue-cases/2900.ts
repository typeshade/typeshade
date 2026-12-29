import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function A(y: number): f32 {
  let s = 0.;
  function B(z: f32, q: f32 = 13.): f32 { return z + q; }
  s += B(1.);
  return s;
}
export function h(x: f32): f32 { return A(x); }
`,
      call: { fn: 'h', args: [5] },
      want: 14,
      now: { value: [0] },
    },
  },
} satisfies IssueCase;
