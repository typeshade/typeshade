import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    moduleArrayElement: {
      source: `"use typeshade";
class P { x: f32 = 1.; }
interface S { m(): f32 }
function mk(p: P): S { return { m(): f32 { return p.x; } }; }
let ga: array<P, 2>;
function mm(): S { return mk(ga[0]); }
export function t(): f32 { ga = [new P(), new P()]; const o = mm(); ga[0] = new P(); ga[0].x = 5.; return o.m(); }
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    writeOnLastPass: {
      source: `"use typeshade";
class P { x: f32 = 1.; }
interface S { m(): f32 }
function mk(p: P): S { return { m(): f32 { return p.x; } }; }
export function t(): f32 { const p = new P(); const o = mk(p); let t = 0.; for (let i = 0; i < 3; i++) { if (i < 2) { t += o.m(); continue; } p.x = 9.; } return t + p.x; }
`,
      call: { fn: 't', args: [] },
      want: 11,
    },
    literalWritesParameter: {
      source: `"use typeshade";
class P { x: f32 = 1.; y: f32 = 2.; }
function four(p: P): f32 { const o = { b(): void { p.x += 4.; } }; o.b(); return p.x; }
export function t(): f32 { const p = new P(); const r = four(p); return r * 10. + p.y; }
`,
      call: { fn: 't', args: [] },
      want: 52,
    },
    partsSwapped: {
      source: `"use typeshade";
class P { x: f32 = 1.; }
interface S { m(): f32 }
function mk(p: P): S { return { m(): f32 { return p.x; } }; }
class W { a: P = new P(); b: P = new P(); }
export function t(): f32 { const w = new W(); w.a.x = 3.; [w.a, w.b] = [w.b, w.a]; return mk(w.b).m(); }
`,
      call: { fn: 't', args: [] },
      want: 3,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    fieldReplaced: {
      source: `"use typeshade";
class P { x: f32 = 1.; }
interface S { m(): f32 }
function mk(p: P): S { return { m(): f32 { return p.x; } }; }
class R { s: S; constructor(s: S) { this.s = s; } }
export function t(): f32 { const p = new P(); const r = new R(mk(p)); r.s = mk(new P()); p.x = 5.; return r.s.m(); }
`,
      call: { fn: 't', args: [] },
      want: 1,
    },
  },
} satisfies IssueCase;
