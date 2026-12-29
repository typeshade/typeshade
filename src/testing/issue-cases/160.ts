import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    doWhile: {
      source: `"use typeshade";
export function f(n: i32): i32 {
  let i: i32 = 0;
  let s: i32 = 0;
  do { s += i; i++; } while (i < n);
  return s;
}`,
      call: { fn: 'f', args: [4] },
      want: 6,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    labelledBreak: {
      source: `"use typeshade";
export function f(n: i32): i32 {
  let s: i32 = 0;
  inner: for (let i: i32 = 0; i < n; i++) {
    if (i === 2) { break inner; }
    s += 1;
  }
  return s;
}`,
      call: { fn: 'f', args: [5] },
      want: 2,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    shiftAndComplement: {
      source: `"use typeshade";
export function f(x: i32, n: i32): i32 {
  const s = x << n;
  const t = ~x;
  return s * 100 + t;
}`,
      call: { fn: 'f', args: [5, 3] },
      want: 3994,
    },
    unaryMinusU32: {
      source: `"use typeshade";
export function f(u: u32): u32 {
  const m = -u;
  return m;
}`,
      call: { fn: 'f', args: [1] },
      want: { refused: ['typeshade TS8003'] },
    },
    sharedCaseClauses: {
      source: `"use typeshade";
export function f(k: i32): i32 {
  switch (k) { case 0: case 1: return 1; default: return 2; }
}`,
      call: { fn: 'f', args: [0] },
      want: 1,
    },
    entryCall: {
      source: `"use typeshade";
@fragment export function fs(): location<0, vec4> { return vec4(1.); }
export function f(x: f32): f32 { const c = fs(); return c.x; }`,
      call: { fn: 'f', args: [0] },
      want: { refused: ['typeshade TS8099'] },
    },
    parameterWrite: {
      source: `"use typeshade";
export function f(a: f32): f32 { a = 1.; return a; }`,
      call: { fn: 'f', args: [5] },
      want: 1,
    },
    constantSelector: {
      source: `"use typeshade";
const K = 1;
export function f(k: i32): i32 {
  switch (k) { case K: return 7; default: return 2; }
}`,
      call: { fn: 'f', args: [1] },
      want: 7,
    },
  },
} satisfies IssueCase;
