import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class A { m(x: f32): f32 { return x; } }
class B extends A { n(): f32 { const g = (y: f32): f32 => y + super.m(1.); return g(1.); } }
export function t(): f32 { return new B().n(); }`,
      call: { fn: 't', args: [] },
      want: 2,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
  },
} satisfies IssueCase;
