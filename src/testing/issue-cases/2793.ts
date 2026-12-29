import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class K<T> { v: f32 = 1.; g(): f32 { return this.v; } }
function f<T>(x: T): f32 { return new K<T | undefined>().g(); }
export function t(): f32 { return f(1.); }
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
    genericClassMethod: {
      source: `"use typeshade";
class K<T> { v: f32 = 1.; g(): f32 { return this.v; } }
class L<T> { g(): f32 { return new K<T | undefined>().g(); } }
export function t(): f32 { return new L<f32>().g(); }
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
  },
} satisfies IssueCase;
