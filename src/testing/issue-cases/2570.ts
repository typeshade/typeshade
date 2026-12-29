import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    mathAbs: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  let h = (1 << 30);
  let k = i32(h + h);
  return f32(Math.abs(k));
}`,
      call: { fn: 't', args: [1, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [-2147483648] },
    },
    absOfMin: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  let h = (1 << 30);
  let k = i32(h + h);
  return f32(abs(min(k, 0)));
}`,
      call: { fn: 't', args: [1, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [-2147483648] },
    },
    arrayPattern: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  let h = (1 << 30);
  let k = i32(h + h);
  const [x, y] = [k, k];
  return f32(abs(x));
}`,
      call: { fn: 't', args: [1, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [-2147483648] },
    },
    forOfElement: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  let h = (1 << 30);
  let k = i32(h + h);
  const a: array<i32, 2> = [k, k];
  let n = 0.;
  for (const x of a) { n += f32(abs(x)); }
  return n;
}`,
      call: { fn: 't', args: [1, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [-4294967296] },
    },
    namespaceCall: {
      source: `"use typeshade";
namespace A { export function g(p: i32): i32 { return abs(p); } }
export function t(ii: i32, vi: u32, f: f32): f32 {
  let h = (1 << 30);
  let k = i32(h + h);
  return f32(A.g(k));
}`,
      call: { fn: 't', args: [1, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [-2147483648] },
    },
    staticField: {
      source: `"use typeshade";
class S { static K = 1 << 30; }
export function t(ii: i32, vi: u32, f: f32): f32 { return f32(abs(i32(S.K + S.K))); }`,
      call: { fn: 't', args: [1, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [-2147483648] },
    },
    structField: {
      source: `"use typeshade";
class S { v: i32 = 0; }
export function t(ii: i32, vi: u32, f: f32): f32 {
  let h = (1 << 30);
  let k = i32(h + h);
  let s = new S();
  s.v = k;
  return f32(abs(s.v));
}`,
      call: { fn: 't', args: [1, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [-2147483648] },
    },
    genericResult: {
      source: `"use typeshade";
function id<T>(a: T): T { return a; }
export function t(ii: i32, vi: u32, f: f32): f32 {
  let h = (1 << 30);
  let k = i32(h + h);
  return f32(abs(id(k)));
}`,
      call: { fn: 't', args: [1, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [-2147483648] },
    },
  },
} satisfies IssueCase;
