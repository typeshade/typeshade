import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    objectLiteralField: {
      source: `"use typeshade";
class S2 { v: f32 = 0.; w: u32 = 0; }
export function t(): f32 {
  let s: S2 = { v: (0xF0000000|0), w: 0 };
  return s.v;
}`,
      call: { fn: 't', args: [] },
      want: -268435456,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    constantDivisorPastI32: {
      source: `"use typeshade";
export function t(x: i32): i32 {
  let a: i32 = x;
  a /= (0xfffffffc);
  return a;
}`,
      call: { fn: 't', args: [100] },
      want: { refused: ['typeshade TS8003'] },
    },
    memberOfUnconstrained: {
      source: `"use typeshade";
function g<Q>(a: Q): f32 { return a.x; }
export function t(x: f32): f32 { return g(vec2(x)); }`,
      want: { refused: ['typeshade TS8022'] },
    },
    circularConstraint: {
      source: `"use typeshade";
function g<Q extends Q | f32>(a: Q): f32 { return a.x; }
export function t(x: f32): f32 { return g(x); }`,
      want: { refused: ['typeshade TS8002'] },
    },
    shadowedStaticOwner: {
      source: `"use typeshade";
class A { static k = 1.; }
function g(A: A): f32 { return A.k; }
export function t(x: f32): f32 { return g(new A()) * x; }`,
      want: { refused: ['typeshade TS8022'] },
    },
    interfaceMergedWithClass: {
      source: `"use typeshade";
interface S2 { v: i32 }
class S2 { v = 0; }
export function t(): f32 { let s = new S2(); return f32(s.v); }`,
      want: { refused: ['typeshade TS8023'] },
    },
  },
} satisfies IssueCase;
