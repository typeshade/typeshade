import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function m(a: f32 | undefined = 5.): f32 { return a ?? 2.; }
export function t(x: f32): f32 {
  const o: f32 | undefined = x > 5. ? 1. : undefined;
  return m(undefined) + m(o) * 10. + m() * 100.;
}`,
      call: { fn: 't', args: [3] },
      want: 555,
      now: { value: [522] },
    },
  },
} satisfies IssueCase;
