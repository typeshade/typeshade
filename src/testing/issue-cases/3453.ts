import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    fieldInitializer: {
      source: `"use typeshade";
interface P { a: f32; b: f32 }
let m: P = { a: 1., b: 2. };
function f(): f32 { m = { a: 80., b: 1. }; return 1.; }
class K { v: f32 = f(); }
export function a(x: f32): f32 { m = { a: 1., b: 2. }; const q = m; const k = new K(); return q.a; }`,
      call: { fn: 'a', args: [0] },
      want: 1,
      now: { value: [80] },
    },
    destructuredGetter: {
      source: `"use typeshade";
interface P { a: f32; b: f32 }
let m: P = { a: 1., b: 2. };
function f(): f32 { m = { a: 80., b: 1. }; return 1.; }
class G { get z(): f32 { return f(); } }
export function b(x: f32): f32 { m = { a: 1., b: 2. }; const g = new G(); const q = m; const { z } = g; return q.a; }`,
      call: { fn: 'b', args: [0] },
      want: 1,
      now: { value: [80] },
    },
    staticThis: {
      source: `"use typeshade";
interface P { a: f32; b: f32 }
class T {
  static s: P = { a: 1., b: 2. };
  static re(): void { T.s = { a: 5., b: 6. }; }
  static go(): f32 { const q = this.s; T.re(); return q.a; }
}
export function c(x: f32): f32 { return T.go(); }`,
      call: { fn: 'c', args: [0] },
      want: 1,
      now: { value: [5] },
    },
  },
} satisfies IssueCase;
