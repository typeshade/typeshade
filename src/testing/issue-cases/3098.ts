import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    local: {
      source: `"use typeshade";
class A { h(): f32 { return 1.; } m() { return this.h() + 1.; } }
class B extends A { h(): u32 { return u32(3); } k(): f32 { const w = this.m(); return w * 2.; } }
export function t(): f32 { return new A().m(); }
`,
      call: { fn: 't', args: [] },
      want: 2,
      now: { compiler: ['typeshade TS8022'], editor: ['typeshade TS8022'] },
    },
    fieldWrite: {
      source: `"use typeshade";
class A { x: f32 = 0.; h(): f32 { return 1.; } m() { return this.h() + 1.; } }
class B extends A { h(): u32 { return u32(3); } k(): f32 { this.x = this.m(); return this.x * 2.; } }
export function t(): f32 { return new A().m(); }
`,
      call: { fn: 't', args: [] },
      want: 2,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    usedSubclass: {
      source: `"use typeshade";
class A { h(): f32 { return 1.; } m() { return this.h() + 1.; } }
class B extends A { h(): u32 { return u32(3); } k(): f32 { const w = this.m(); return w * 2.; } }
export function t(): f32 { return new B().k(); }
`,
      call: { fn: 't', args: [] },
      want: { refused: ['typeshade TS8003'] },
      now: {
        compiler: ['typeshade TS8003', 'typeshade TS8022'],
        editor: ['typeshade TS8003', 'typeshade TS8022'],
      },
    },
  },
} satisfies IssueCase;
