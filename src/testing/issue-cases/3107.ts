import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
type F = (a: f32) => f32;
function w(f: F): f32 { const o = { m(): f32 { return f(3.); } }; return o.m(); }
export function t(): f32 { let h: F = (a) => a * 2.; if (h(1.) > 1.) { h = (a) => a + 1.; } return w(h); }
`,
      call: { fn: 't', args: [] },
      want: 4,
      now: { compiler: ['typeshade TS8004'], editor: ['typeshade TS8004'] },
    },
    genericLocalFunction: {
      source: `"use typeshade";
type F = (a: f32) => f32;
function w(f: F): f32 { const g = <T extends f32 | i32>(x: T): f32 => f(f32(x)); return g(3.); }
export function t(): f32 { let h: F = (a) => a * 2.; if (h(1.) > 1.) { h = (a) => a + 1.; } return w(h); }
`,
      call: { fn: 't', args: [] },
      want: 4,
      now: { compiler: ['typeshade TS8004'], editor: ['typeshade TS8004'] },
    },
    numberParameter: {
      source: `"use typeshade";
type F = (a: f32) => f32;
function w(f: F): f32 { const g = (x: number): f32 => f(f32(x)); return g(3.); }
export function t(): f32 { let h: F = (a) => a * 2.; if (h(1.) > 1.) { h = (a) => a + 1.; } return w(h); }
`,
      call: { fn: 't', args: [] },
      want: 4,
      now: { compiler: ['typeshade TS8004'], editor: ['typeshade TS8004'] },
    },
  },
} satisfies IssueCase;
