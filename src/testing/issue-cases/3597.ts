import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    held: {
      source: `"use typeshade";
interface P { x: f32 }
type W = (p: P, q: f32) => f32;
function b(p: P): f32 { p.x += 1.; return p.x; }
export function f(x: f32): f32 {
  const p: P = { x: 1. };
  const h: W = b;
  return h(p, 4.) + p.x * 10.;
}
`,
      call: { fn: 'f', args: [1] },
      want: 22,
      now: { compiler: ['typeshade TS8073'], editor: ['typeshade TS8073'] },
    },
    handedOver: {
      source: `"use typeshade";
interface P { x: f32 }
type W = (p: P, q: f32) => f32;
function b(p: P): f32 { p.x += 1.; return p.x; }
function use(p: P, g: W): f32 { return g(p, 4.); }
export function f(x: f32): f32 { const p: P = { x: 1. }; return use(p, b) + p.x * 10.; }
`,
      call: { fn: 'f', args: [1] },
      want: 22,
      now: { compiler: ['typeshade TS8073'], editor: ['typeshade TS8073'] },
    },
    chosen: {
      source: `"use typeshade";
interface P { x: f32 }
type W = (p: P, q: f32) => f32;
function a(p: P, q: f32): f32 { return p.x + q; }
function b(p: P): f32 { p.x += 1.; return p.x; }
export function f(x: f32): f32 { const p: P = { x: 1. }; const h: W = x > 5. ? a : b; return h(p, 4.) + p.x * 10.; }
`,
      call: { fn: 'f', args: [1] },
      want: 22,
      now: { compiler: ['typeshade TS8073'], editor: ['typeshade TS8073'] },
    },
  },
} satisfies IssueCase;
