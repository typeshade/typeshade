import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    rightSideOfNullishThatNeverRuns: {
      source: `"use typeshade";
class A {
  t: f32 = 0.;
  f: f32;
  p?: f32;
  constructor(q: f32) { this.p = q; this.t = this.p ?? this.f; this.f = q; }
}
export function k(x: f32): f32 { return new A(x).t; }`,
      call: { fn: 'k', args: [3] },
      want: 3,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    elementsOfAListShareOneMark: {
      source: `"use typeshade";
class A {
  f: f32;
  t: f32 = 0.;
  constructor(q: f32) {
    const xs: array<A, 2> = [G, this];
    this.t = xs[0].f;
    this.f = q;
  }
}
let G: A;
export function k(x: f32): f32 { G = { f: 5., t: 0. }; return new A(x).t; }`,
      call: { fn: 'k', args: [3] },
      want: 5,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
  },
} satisfies IssueCase;
