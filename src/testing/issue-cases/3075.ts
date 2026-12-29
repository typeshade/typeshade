import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class B<T> { constructor(public v: T) {} }
export function f(x: f32): f32 { return new B(x).v; }
`,
      call: { fn: 'f', args: [2] },
      want: 2,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
  },
} satisfies IssueCase;
