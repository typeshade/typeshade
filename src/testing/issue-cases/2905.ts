import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function g(y: f32): f32 { return 13.; }
function on(g: (p: f32) => f32): f32 {
  const o = { v: 1., m(y: f32): f32 { return g(y); } };
  return o.m(41.);
}
export function h(x: f32): f32 { return on((e) => e * 2.); }
`,
      call: { fn: 'h', args: [5] },
      want: 82,
      now: { value: [13] },
    },
  },
} satisfies IssueCase;
