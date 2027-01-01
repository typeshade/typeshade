import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    result: {
      source: `"use typeshade";
type K = 'a' | 'b';
function mk(x: f32): K | undefined {
  if (x > 0.) { return 'b'; }
  return undefined;
}
export function f(x: f32): f32 {
  const k = mk(x);
  return k === 'b' ? 1. : 2.;
}
`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    parameter: {
      source: `"use typeshade";
type K = 'a' | 'b';
function g(k?: K): f32 { return k === 'b' ? 1. : 2.; }
export function f(x: f32): f32 { return g('b') + g() * 10.; }
`,
      call: { fn: 'f', args: [1] },
      want: 21,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    afterATest: {
      source: `"use typeshade";
type K = 'a' | 'b';
function g(k?: K): f32 { if (k !== undefined) { return k === 'b' ? 1. : 2.; } return 3.; }
export function f(x: f32): f32 { return g('b') + g() * 10.; }
`,
      call: { fn: 'f', args: [1] },
      want: 31,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    nullish: {
      source: `"use typeshade";
type K = 'a' | 'b';
function g(k?: K): f32 { return (k ?? 'a') === 'b' ? 1. : 2.; }
export function f(x: f32): f32 { return g('b') + g() * 10.; }
`,
      call: { fn: 'f', args: [1] },
      want: 21,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    field: {
      source: `"use typeshade";
type K = 'a' | 'b';
class C { k?: K; }
export function f(x: f32): f32 {
  const c = new C();
  c.k = 'b';
  return c.k === 'b' ? 1. : 2.;
}
`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    switched: {
      source: `"use typeshade";
type K = 'a' | 'c';
function g(k?: K): f32 { switch (k) { case 'c': return 1.; default: return 2.; } }
export function f(x: f32): f32 { return g('c') + g() * 10.; }
`,
      call: { fn: 'f', args: [1] },
      want: 21,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
