import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class A { static id(x): f32 { return x; } }
class B extends A { static f(): f32 { return super.id(u32(1)); } }
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: [], editor: [] },
    },
    instanceMethod: {
      source: `"use typeshade";
class A { id(x): f32 { return x; } }
class B extends A { f(): f32 { return super.id(u32(1)); } }
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: [], editor: [] },
    },
  },
} satisfies IssueCase;
