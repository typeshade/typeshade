import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function h(x: f32): f32 {
  const c = 3.;
  const l = (y: f32) => y * c;
  const o = { m(y: f32): f32 { return l(y); } };
  return o.m(x);
}
`,
      call: { fn: 'h', args: [5] },
      want: 15,
      now: { compiler: ['typeshade TS8022'], editor: ['typeshade TS8022'] },
    },
    withAWrittenResultType: {
      source: `"use typeshade";
export function h(x: f32): f32 {
  const c = 3.;
  const l = (y: f32): f32 => y * c;
  const o = { m(y: f32): f32 { return l(y); } };
  return o.m(x);
}
`,
      call: { fn: 'h', args: [5] },
      want: 15,
    },
  },
} satisfies IssueCase;
