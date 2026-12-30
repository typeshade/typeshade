import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function a(g: (p: f32) => f32): f32 { const o = { m(y: f32): f32 { return g(y); } }; return o.m(2.); }
function on(g: (p: f32) => f32): f32 { return a((q) => g(q)); }
class C { k: f32 = 3.; run(): f32 { const f = (p: f32): f32 => p * this.k; return on(f); } }
export function h(x: f32): f32 { return new C().run(); }
`,
      call: { fn: 'h', args: [5] },
      want: 6,
      now: { compiler: ['typeshade TS8015'], editor: [] },
    },
  },
} satisfies IssueCase;
