import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
interface P { a: f32; b: f32 }
export function t(x: f32): f32 {
  let l: P = { a: 1., b: 2. };
  const r = (): void => { l = { a: 5., b: 6. }; };
  const p = l;
  r();
  return p.a;
}`,
      call: { fn: 't', args: [0] },
      want: 1,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
