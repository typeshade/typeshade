import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function ap(g: (y: f32) => f32, y: f32): f32 { return g(y); }
class L { m(y): f32 { return f32(y); } }
export function h(x: f32): f32 { return ap(new L().m, x); }
`,
      call: { fn: 'h', args: [5] },
      want: 5,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    staticMethod: {
      source: `"use typeshade";
function ap(g: (y: f32) => f32, y: f32): f32 { return g(y); }
class L { static m(y): f32 { return f32(y); } }
export function h(x: f32): f32 { return ap(L.m, x); }
`,
      call: { fn: 'h', args: [5] },
      want: 5,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    heldInConst: {
      source: `"use typeshade";
class L { m(y): f32 { return f32(y); } }
export function h(x: f32): f32 { const l = new L(); const m = l.m; return m(x); }
`,
      call: { fn: 'h', args: [5] },
      want: 5,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
  },
} satisfies IssueCase;
