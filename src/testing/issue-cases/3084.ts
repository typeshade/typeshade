import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    constructor: {
      source: `"use typeshade";
class A { w: f32; h(): f32 { return 1.; } constructor() { this.w = this.h() + 1.; } }
class B extends A { h(): u32 { return u32(3); } }
export function t(): f32 { return new A().w; }
`,
      call: { fn: 't', args: [] },
      want: 2,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    fieldInitializer: {
      source: `"use typeshade";
class A { h(): f32 { return 1.; } v: f32 = this.h() + 1.; }
class B extends A { h(): u32 { return u32(3); } constructor() { super(); } }
export function t(): f32 { return new A().v; }
`,
      call: { fn: 't', args: [] },
      want: 2,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
