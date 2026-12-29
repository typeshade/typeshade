import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
interface P { k: f32 }
function two(b: P, c?: P): f32 { b.k += 1.; return c === undefined ? 0. : c.k; }
export function t(x: f32): f32 { const n: P = { k: x }; return two(n, n); }
`,
      call: { fn: 't', args: [3] },
      want: { refused: ['typeshade TS8074'] },
      now: { value: [3] },
    },
    classObject: {
      source: `"use typeshade";
class P { k: f32 = 0.; }
function two(b: P, c?: P): f32 { b.k += 1.; return c === undefined ? 0. : c.k; }
export function t(x: f32): f32 { const n = new P(); n.k = x; return two(n, n); }
`,
      call: { fn: 't', args: [3] },
      want: { refused: ['typeshade TS8074'] },
      now: { value: [3] },
    },
    arrayObject: {
      source: `"use typeshade";
function two(b: array<f32, 2>, c?: array<f32, 2>): f32 { b[0] += 1.; return c === undefined ? 0. : c[0]; }
export function t(x: f32): f32 { const n: array<f32, 2> = [x, 0.]; return two(n, n); }
`,
      call: { fn: 't', args: [3] },
      want: { refused: ['typeshade TS8074'] },
      now: { value: [3] },
    },
    moduleVariable: {
      source: `"use typeshade";
interface P { k: f32 }
let m: P = { k: 0. };
function one(c?: P): f32 { m.k += 1.; return c === undefined ? 0. : c.k; }
export function t(x: f32): f32 { m = { k: x }; return one(m); }
`,
      call: { fn: 't', args: [3] },
      want: { refused: ['typeshade TS8074'] },
    },
  },
} satisfies IssueCase;
