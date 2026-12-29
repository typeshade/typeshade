import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
interface P { x: f32 }
function up(q: P): void { q.x = 5.; }
export function f(): f32 {
  const p: P = { x: 1. };
  const o = { get(): f32 { return p.x; } };
  up(p);
  return o.get();
}
`,
      call: { fn: 'f', args: [] },
      want: 5,
    },
    methodWritesInstance: {
      source: `"use typeshade";
class P { x: f32 = 1.; up(): void { this.x = 5.; } }
export function f(): f32 {
  const p = new P();
  const o = { get(): f32 { return p.x; } };
  p.up();
  return o.get();
}
`,
      call: { fn: 'f', args: [] },
      want: 5,
    },
    functionWritesInstance: {
      source: `"use typeshade";
class P { x: f32 = 1.; }
function up(q: P): void { q.x = 5.; }
export function f(): f32 {
  const p = new P();
  const o = { get(): f32 { return p.x; } };
  up(p);
  return o.get();
}
`,
      call: { fn: 'f', args: [] },
      want: 5,
    },
    literalMethodWritesInstance: {
      source: `"use typeshade";
class P { x: f32 = 1.; }
export function f(): f32 {
  const p = new P();
  const o = { set(): void { p.x = 5.; }, get(): f32 { return p.x; } };
  o.set();
  return o.get() * 10. + p.x;
}
`,
      call: { fn: 'f', args: [] },
      want: 55,
    },
  },
} satisfies IssueCase;
