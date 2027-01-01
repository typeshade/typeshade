import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    generic: {
      source: `"use typeshade";
class A<T> { r: T; constructor(r: T) { this.r = r; } }
function rd(a: A<f32 | boolean>): f32 { return typeof a.r === 'number' ? a.r : 9.; }
export function f(x: f32): f32 { const a = new A<boolean | f32>(3.); return rd(a); }
`,
      call: { fn: 'f', args: [1] },
      want: 3,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    override: {
      source: `"use typeshade";
class A { g(): f32 | boolean { return 1.; } }
class B extends A { g(): boolean | f32 { return 3.; } }
export function f(x: f32): f32 { const o: A = x > 0. ? new B() : new A(); const r = o.g(); return typeof r === 'number' ? r : 9.; }
`,
      call: { fn: 'f', args: [1] },
      want: 3,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    functionResult: {
      source: `"use typeshade";
type F = () => f32 | boolean;
function mk(): boolean | f32 { return 3.; }
function use(g: F): f32 { const r = g(); return typeof r === 'number' ? r : 9.; }
export function f(x: f32): f32 { return use(mk); }
`,
      call: { fn: 'f', args: [1] },
      want: 3,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    list: {
      source: `"use typeshade";
function use(u: array<f32 | boolean, 1>): f32 { const r = u[0]; return typeof r === 'number' ? r : 9.; }
export function f(x: f32): f32 { const v: array<boolean | f32, 1> = [3.]; return use(v); }
`,
      call: { fn: 'f', args: [1] },
      want: 3,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
