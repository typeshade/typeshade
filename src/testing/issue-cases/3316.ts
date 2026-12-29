import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function t(v: f32): f32 {
  const xs = [1., 2.];
  let u = v;
  const n = (t: f32): f32 => { for (const x of xs) { u += u + n(1.); } return u + t; };
  return n(v);
}`,
      call: { fn: 't', args: [1] },
      want: { refused: 'any' },
      now: { throws: 'Maximum call stack size exceeded.' },
    },
  },
} satisfies IssueCase;
