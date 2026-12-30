import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    closureOverParameter: {
      source: `"use typeshade";
type T1 = (a: f32) => f32;
type T2 = (a: f32, b: f32) => f32;
export function f(): f32 {
  let mk: (z: f32, g: T2) => T1 = (z, g) => (q) => g(q, z);
  const a = mk(2., (q, i) => q + i);
  return a(3.);
}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(f(), 0., 0., 1.);
}
`,
      call: { fn: 'f', args: [] },
      want: 5,
      now: { throws: 'Maximum call stack size exceeded.' },
    },
  },
} satisfies IssueCase;
