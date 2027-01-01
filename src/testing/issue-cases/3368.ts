import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function t(x: f32): f32 {
  let s = x;
  for (let i = 0; i < 2; i++) { const i = 5.; s += i; }
  return s;
}`,
      call: { fn: 't', args: [0] },
      want: 10,
    },
    letInTheBlock: {
      source: `"use typeshade";
export function t(x: f32): f32 {
  let s = x;
  for (let i = 0; i < 2; i++) { let i = 5.; s += i; }
  return s;
}`,
      call: { fn: 't', args: [0] },
      want: 10,
    },
  },
} satisfies IssueCase;
