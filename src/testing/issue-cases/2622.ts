import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    lostRefusal: {
      source: `"use typeshade";
class P { v: f32; constructor(v: f32) { this.v = v; } add(o: f32): P { return new P(this.v + o); } }
function ap(p: P, g: (a: f32) => P): P { return g(p.v); }
export function f(xs: array<f32, 2>): f32 {
  return ap(new P(1.), new P(f32(xs.map((e) => { const k: i32 = e; return e; })[0])).add).v;
}`,
      want: { refused: ['typeshade TS8003'] },
    },
    receiverEffectOnce: {
      source: `"use typeshade";
class P { v: f32; constructor(v: f32) { this.v = v; } add(o: f32): P { return new P(this.v + o); } }
let n: f32 = 0.;
function tP(): P | undefined { n += 1.; return new P(n); }
function ap(p: P, g: (a: f32) => P): P { return g(p.v); }
export function f(x: f32): f32 {
  n = 0.;
  const r = ap(new P(x), (tP() ?? new P(9.)).add);
  return r.v + n * 100.;
}`,
      call: { fn: 'f', args: [10] },
      want: 111,
      wantByReading:
        'TypeScript would lose "this" on a method taken as a value; the language binds it, and the receiver is one expression, so tP runs once.',
    },
  },
} satisfies IssueCase;
