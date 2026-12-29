import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function K(y: number): f32 { return f32(y) + 2.; }
function f(v: f32, k: f32 = K(5.)): f32 { return v * k; }
export function h(x: f32): f32 { return f(x); }
`,
      call: { fn: 'h', args: [5] },
      want: 35,
      now: { compiler: ['typeshade TS8020'], editor: ['typeshade TS8020'] },
    },
    arrowConst: {
      source: `"use typeshade";
const K = (y: number): f32 => f32(y) + 2.;
function f(v: f32, k: f32 = K(5.)): f32 { return v * k; }
export function h(x: f32): f32 { return f(x); }
`,
      call: { fn: 'h', args: [5] },
      want: 35,
      now: { compiler: ['typeshade TS8020'], editor: ['typeshade TS8020'] },
    },
    namespaceArrow: {
      source: `"use typeshade";
namespace A { export const K = (y: number): f32 => f32(y) + 2.; }
function f(v: f32, k: f32 = A.K(5.)): f32 { return v * k; }
export function h(x: f32): f32 { return f(x); }
`,
      call: { fn: 'h', args: [5] },
      want: 35,
      now: { compiler: ['typeshade TS8020'], editor: ['typeshade TS8020'] },
    },
    genericArrow: {
      source: `"use typeshade";
const K = <T>(y: T): f32 => 7.;
function f(v: f32, k: f32 = K(5.)): f32 { return v * k; }
export function h(x: f32): f32 { return f(x); }
`,
      call: { fn: 'h', args: [5] },
      want: 35,
      now: { compiler: ['typeshade TS8020'], editor: ['typeshade TS8020'] },
    },
  },
} satisfies IssueCase;
