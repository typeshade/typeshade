import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function f(x: u32): u32 {
  let q: u32 = x;
  q += 3 * 2;
  return q;
}`,
      call: { fn: 'f', args: [10] },
      want: 16,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    arithmeticOnU32: {
      source: `"use typeshade";
export function f(x: u32): u32 {
  let q: u32 = x;
  q -= 3 * 2;
  q *= 3 * 2;
  q %= 3 * 3;
  return q;
}`,
      call: { fn: 'f', args: [10] },
      want: 6,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    bitwiseOnU32: {
      source: `"use typeshade";
export function f(x: u32): u32 {
  let q: u32 = x;
  q &= 3 * 5;
  q |= 8 * 2;
  q ^= 3 * 2;
  return q;
}`,
      call: { fn: 'f', args: [10] },
      want: 28,
    },
    shiftsOnU32: {
      source: `"use typeshade";
export function f(x: u32): u32 {
  let q: u32 = x;
  q <<= 1 + 2;
  q >>= 1 + 1;
  return q;
}`,
      call: { fn: 'f', args: [10] },
      want: 20,
    },
    i32Target: {
      source: `"use typeshade";
export function f(x: i32): i32 {
  let q: i32 = x;
  q += 3 * 2;
  return q;
}`,
      call: { fn: 'f', args: [10] },
      want: 16,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    f32Target: {
      source: `"use typeshade";
export function f(x: f32): f32 {
  let q: f32 = x;
  q += 3 * 2;
  return q;
}`,
      call: { fn: 'f', args: [10] },
      want: 16,
    },
  },
} satisfies IssueCase;
