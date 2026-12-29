import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class B { v: f32 = 1.; get q(): f32 { return 1.; } }
class D extends B { get q(): f32 { return 3.; } }
function f(b: B): f32 { const { q } = b; return q; }
export function t(): f32 { return f(new D()); }
`,
      call: { fn: 't', args: [] },
      want: 3,
      now: { value: [1] },
    },
  },
} satisfies IssueCase;
