import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class C { a: f32 = 1.; b: f32 = 2.; sw(): void { [this.a, this.b] = [this.b, this.a]; } }
export function t(x: f32): f32 { const c = new C(); c.sw(); return c.a * 10. + c.b; }
`,
      call: { fn: 't', args: [0] },
      want: 21,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
  },
} satisfies IssueCase;
