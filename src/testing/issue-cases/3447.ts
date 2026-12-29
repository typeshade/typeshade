import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class P {
  k: array<f32, 2> = [1., 2.];
  set(x: f32): P { this.k[0] = x; return this; }
}
export function f(x: f32): f32 {
  const p = new P();
  const s = p.set(5.).k;
  return s[0];
}`,
      call: { fn: 'f', args: [0] },
      want: 5,
      now: { value: [1] },
    },
    newReceiver: {
      source: `"use typeshade";
class P {
  k: array<f32, 2> = [1., 2.];
  set(x: f32): P { this.k[0] = x; return this; }
}
export function f(x: f32): f32 {
  const s = new P().set(5.).k;
  return s[0];
}`,
      call: { fn: 'f', args: [0] },
      want: 5,
      now: { throws: 'typeshade/cpu: unbound _chain' },
    },
    argumentThatCounts: {
      source: `"use typeshade";
let n: f32 = 0.;
function mark(v: f32): f32 { n += 1.; return v; }
class P { k: array<f32, 2> = [1., 2.]; me(x: f32): P { return this; } }
let gp: P;
export function f(x: f32): f32 {
  n = 0.;
  gp = new P();
  const s = gp.me(mark(2.)).k;
  return n * 10. + s[0];
}`,
      call: { fn: 'f', args: [0] },
      want: 11,
      now: { value: [1] },
    },
    secondCallOfTheChain: {
      source: `"use typeshade";
let n: f32 = 0.;
function mark(v: f32): f32 { n += 1.; return v; }
class P { k: array<f32, 2> = [1., 2.]; me(x: f32): P { return this; } }
let gp: P;
export function f(x: f32): f32 {
  n = 0.;
  gp = new P();
  const s = gp.me(1.).me(mark(2.)).k;
  return n * 10. + s[0];
}`,
      call: { fn: 'f', args: [0] },
      want: 11,
      now: { value: [1] },
    },
    letDeclaration: {
      source: `"use typeshade";
class P {
  k: array<f32, 2> = [1., 2.];
  set(x: f32): P { this.k[0] = x; return this; }
}
export function f(x: f32): f32 {
  const p = new P();
  let s = p.set(5.).k;
  return s[0];
}`,
      call: { fn: 'f', args: [0] },
      want: 5,
      now: { value: [1] },
    },
  },
} satisfies IssueCase;
