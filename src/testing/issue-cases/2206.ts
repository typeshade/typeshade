import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    arithmeticArm: {
      source: `"use typeshade";
export function f(c: bool, k: i32): i32 { return k + (c ? 1 + 1 : 2); }
export function t(k: i32): i32 { return f(true, k); }`,
      call: { fn: 't', args: [3] },
      want: 5,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    constInitializer: {
      source: `"use typeshade";
export function f(c: bool, k: i32): i32 { const v = c ? 128 : 4; return k & v; }
export function t(k: i32): i32 { return f(true, k); }`,
      call: { fn: 't', args: [255] },
      want: 128,
    },
    declaredTarget: {
      source: `"use typeshade";
export function f(c: bool, k: i32): i32 { const r: i32 = k + (c ? 1 + 1 : 2); return r; }
export function t(k: i32): i32 { return f(true, k); }`,
      call: { fn: 't', args: [3] },
      want: 5,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
