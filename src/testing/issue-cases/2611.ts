import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class P {
  v: f32;
  constructor(v: f32) { this.v = v; }
}
export function f(xs: array<f32, 2>): f32 {
  return new P(xs.map((e) => { const k: i32 = e; return e; })[0]).v;
}`,
      want: { refused: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
