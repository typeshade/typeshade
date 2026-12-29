import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function f(): f32 { const a = 5.; const h = (g: () => f32): f32 => a + g(); const k = (v: f32): f32 => h(() => v); return k(2.) + k(3.); }
export function t(): f32 { return f(); }`,
      call: { fn: 't', args: [] },
      want: 15,
    },
    genericCallee: {
      source: `"use typeshade";
export function t(): f32 { const a = 5.; const h = <T extends f32>(g: T): f32 => a + g; const k = (v: f32): f32 => h(v); return k(2.) + k(3.); }`,
      call: { fn: 't', args: [] },
      want: 15,
    },
    functionDeclarations: {
      source: `"use typeshade";
export function t(): f32 { let a = 5.; function h(g: () => f32): f32 { a += 1.; return a + g(); } function k(v: f32): f32 { return h(() => v); } return k(2.) + k(3.); }`,
      call: { fn: 't', args: [] },
      want: 18,
    },
  },
} satisfies IssueCase;
