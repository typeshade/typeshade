import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    constName: {
      source: `"use typeshade";
class H {
  k: f32 = 0.;
  gcd = (a: f32, b: f32): f32 => b == 0. ? a : this.gcd(b, a % b);
}
export function f(x: f32): f32 {
  const h = new H();
  const s = h.gcd(12., 8.);
  return s;
}
`,
      call: { fn: 'f', args: [1] },
      want: 4,
      now: { throws: 'Maximum call stack size exceeded.' },
    },
    letName: {
      source: `"use typeshade";
class H {
  k: f32 = 0.;
  gcd = (a: f32, b: f32): f32 => b == 0. ? a : this.gcd(b, a % b);
}
export function f(x: f32): f32 {
  const h = new H();
  let s = h.gcd(12., 8.);
  return s;
}
`,
      call: { fn: 'f', args: [1] },
      want: 4,
      now: { throws: 'Maximum call stack size exceeded.' },
    },
    typedConst: {
      source: `"use typeshade";
class H {
  k: f32 = 0.;
  gcd = (a: f32, b: f32): f32 => b == 0. ? a : this.gcd(b, a % b);
}
export function f(x: f32): f32 {
  const h = new H();
  const s: f32 = h.gcd(12., 8.);
  return s;
}
`,
      call: { fn: 'f', args: [1] },
      want: 4,
      now: { throws: 'Maximum call stack size exceeded.' },
    },
  },
} satisfies IssueCase;
