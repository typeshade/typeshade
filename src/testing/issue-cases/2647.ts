import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function h(x: f32): f32 {
  function rep(g: (v: f32) => f32, v: f32, n: i32): f32 { if (n <= 0) { return v; } return rep(g, g(v), n - 1); }
  return rep((v) => v * 2., x, 2);
}
`,
      call: { fn: 'h', args: [2.5] },
      want: 10,
      now: { compiler: ['typeshade TS8031'], editor: ['typeshade TS8031'] },
    },
  },
} satisfies IssueCase;
