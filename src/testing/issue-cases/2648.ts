import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function h(x: f32): f32 { const k = 2; const f = <T>(v: T): i32 => k; return f32(f(x)); }`,
      call: { fn: 'h', args: [1] },
      want: 2,
    },
    inferredResult: {
      source: `"use typeshade";
export function h(x: f32): f32 { const k = 2; const f = <T>(v: T) => k; return f32(f(x)); }`,
      call: { fn: 'h', args: [1] },
      want: 2,
    },
  },
} satisfies IssueCase;
