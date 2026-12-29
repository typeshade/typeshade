import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    longerTwice: {
      source: `"use typeshade";
interface P { k: f32; }
type T3 = (p: P, i: f32, j: f32) => f32;
type T4 = (p: P, i: f32, j: f32, l: f32) => f32;
function w1(p: P): f32 { p.k = 9.; return p.k; }
export function f(): f32 {
  const p: P = { k: 1. };
  const b = w1;
  const c: T3 = b;
  const e: T4 = c;
  return e(p, 1., 1., 1.);
}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(f(), 0., 0., 1.);
}
`,
      call: { fn: 'f', args: [] },
      want: 9,
      now: { throws: "undefined is not an object (evaluating 'e.op')" },
    },
  },
} satisfies IssueCase;
