import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
abstract class A { constructor(public a: f32) {} abstract v(): f32; }
class B extends A { constructor(a: f32) { super(a); } v(): f32 { return this.a; } }
function g(s: A): f32 { return s.v(); }
export function t(x: f32): f32 { return new B(x).v(); }
`,
      call: { fn: 't', args: [2] },
      want: 2,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    handedDerivedValue: {
      source: `"use typeshade";
abstract class A { constructor(public a: f32) {} abstract v(): f32; }
class B extends A { constructor(a: f32) { super(a); } v(): f32 { return this.a; } }
function g(s: A): f32 { return s.v(); }
export function t(x: f32): f32 { return g(new B(x)); }
`,
      call: { fn: 't', args: [2] },
      want: 2,
    },
  },
} satisfies IssueCase;
