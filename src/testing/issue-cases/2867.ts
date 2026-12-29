import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
let n: f32 = 0.;
export function t(): f32 {
  let s = 0.;
  while (s < 2.) { s += 1.; let n = 100.; }
  return s * 1000. + n;
}
`,
      call: { fn: 't', args: [] },
      want: 2000,
      now: { value: [2100] },
    },
  },
} satisfies IssueCase;
