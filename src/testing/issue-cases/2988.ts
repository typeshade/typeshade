import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
interface P { k: f32 }
export function t(x: f32): f32 {
  const n: P = { k: x }; const q: P = { k: 5. };
  const f = (a: f32): f32 => { n.k += q.k + a; return n.k; };
  const g = f;
  const r = g(1.); q.k = 7.;
  return r * 100. + g(2.) + n.k + q.k;
}
`,
      call: { fn: 't', args: [3] },
      want: 943,
      now: { compiler: ['typeshade TS8074'], editor: ['typeshade TS8074'] },
    },
  },
} satisfies IssueCase;
