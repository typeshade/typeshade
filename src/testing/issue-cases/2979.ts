import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function deep(f: (a: f32) => f32): f32 { return f(1.) * 2.; }
function ap(f: (a: f32) => f32): f32 { return deep((w) => f(w) + 1.); }
export function t(x: f32): f32 { const h0 = (w: f32): f32 => w + x; let h = h0; return ap(h); }`,
      call: { fn: 't', args: [3] },
      want: 10,
    },
    namedLocalFunction: {
      source: `"use typeshade";
function ap(f: (a: f32) => f32): f32 { const k = (w: f32): f32 => f(w) + 1.; return k(1.); }
export function t(x: f32): f32 { const h0 = (w: f32): f32 => w + x; let h = h0; return ap(h); }`,
      call: { fn: 't', args: [3] },
      want: 5,
    },
    mapCallback: {
      source: `"use typeshade";
function ap(f: (a: f32) => f32): f32 { const xs: array<f32, 2> = [1., 2.]; const ys = xs.map((w) => f(w)); return ys[0] + ys[1]; }
export function t(x: f32): f32 { const h0 = (w: f32): f32 => w + x; let h = h0; return ap(h); }`,
      call: { fn: 't', args: [3] },
      want: 9,
    },
  },
} satisfies IssueCase;
