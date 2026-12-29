import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    typedI32Let: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  let h = (1 << 30);
  let r: i32 = h + h + ii;
  return f32(r);
}`,
      call: { fn: 't', args: [3, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
    },
    vectorArgument: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  let h = (1 << 30);
  const v = vec2i(ii, h + h);
  return f32(v.y);
}`,
      call: { fn: 't', args: [3, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
    },
    parameterArgument: {
      source: `"use typeshade";
function g(x: i32): i32 { return x; }
export function t(ii: i32, vi: u32, f: f32): f32 {
  let h = (1 << 30);
  return f32(g(h + h));
}`,
      call: { fn: 't', args: [3, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
    },
    declaredResult: {
      source: `"use typeshade";
function g(x: i32): i32 {
  let h = (1 << 30);
  return h + h + x;
}
export function t(ii: i32, vi: u32, f: f32): f32 {
  return f32(g(ii));
}`,
      call: { fn: 't', args: [3, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
    },
    agreeingBitRoot: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  let h = (0xFFFFFFFF & 0x40000000);
  return f32(h + h + ii);
}`,
      call: { fn: 't', args: [3, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [-2147483648] },
    },
    negativeMultiplier: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  return f32(ii + (5|0) * -1e9);
}`,
      call: { fn: 't', args: [3, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [-705032704] },
    },
    undeclaredReturn: {
      source: `"use typeshade";
function g(): i32 {
  let h = (1 << 30);
  return h + h;
}
export function t(ii: i32, vi: u32, f: f32): f32 {
  return f32(g());
}`,
      call: { fn: 't', args: [3, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
    },
    agreeingRootAtMaximum: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  let h = (0xFFFFFFFF & 0x7FFFFFFF);
  return f32(h + 1 + ii);
}`,
      call: { fn: 't', args: [3, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [-2147483648] },
    },
  },
} satisfies IssueCase;
