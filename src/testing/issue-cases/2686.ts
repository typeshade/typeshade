import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class A { h(): f32 { return 3.; } }
class B extends A { v: f32 = super.h() + 1.; }
export function t(): f32 { return new B().v; }
`,
      call: { fn: 't', args: [] },
      want: 4,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
  },
} satisfies IssueCase;
