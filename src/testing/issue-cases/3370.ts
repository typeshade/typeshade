import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
let n: f32 = 0.;
function g(z: f32): f32 { n += 1.; return z; }
export function t(x: f32): f32 {
  n = 0.;
  let q: f32 | undefined = undefined;
  const f = (): void => { q ??= g(3.); };
  f(); f();
  return n * 10. + (q ?? 1.);
}
`,
      call: { fn: 't', args: [3] },
      want: 13,
      now: { value: [21] },
    },
  },
} satisfies IssueCase;
