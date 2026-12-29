import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function dflt(a: f32, x: f32 = 3.): f32 { return a + x; }
export function t(): f32 {
  let o: f32 | undefined = 4.;
  const h = (): f32 => { o = undefined; return 1.; };
  const b = h();
  return dflt(1., o);
}
`,
      call: { fn: 't', args: [] },
      want: 4,
    },
  },
} satisfies IssueCase;
