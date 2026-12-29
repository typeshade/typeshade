import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function apply<U>(g: (a: U) => U, x: U): U { return g(x); }
function h<V>(x: V): V { return apply<V>((a: V) => a, x); }
export function t(): f32 { return h(1.); }`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
