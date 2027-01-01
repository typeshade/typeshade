import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    statement: {
      source: `"use typeshade";
type F = (a: f32) => f32;
function dbl(a: f32): f32 { return a * 2.; }
function g(x: f32, h?: F): f32 { if (h !== undefined) { return h(x); } return x; }
export function f(x: f32): f32 { return g(x, dbl) + g(x) * 10.; }
`,
      call: { fn: 'f', args: [1] },
      want: 12,
      now: {
        compiler: ['typeshade TS8003', 'typeshade TS8019'],
        editor: ['typeshade TS8003', 'typeshade TS8019'],
      },
    },
    choice: {
      source: `"use typeshade";
type F = (a: f32) => f32;
function dbl(a: f32): f32 { return a * 2.; }
function g(x: f32, h?: F): f32 { return h === undefined ? x : h(x); }
export function f(x: f32): f32 { return g(x, dbl); }
`,
      call: { fn: 'f', args: [1] },
      want: 2,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
