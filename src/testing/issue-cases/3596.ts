import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
type F = (a: f32) => f32;
function dbl(a: f32): f32 { return a * 2.; }
export function f(x: f32): f32 {
  const r: f32 | F = x > 0. ? dbl : x;
  if (typeof r === 'function') { return r(4.); }
  return r;
}
`,
      call: { fn: 'f', args: [1] },
      want: 8,
      now: { compiler: ['typeshade TS8004'], editor: ['typeshade TS8004'] },
    },
  },
} satisfies IssueCase;
