import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    writeThenRead: {
      source: `"use typeshade";
interface P { a: f32 }
let m: P = { a: 0. };
function g(p: P, d: f32): f32 { m.a = d; return p.a; }
export function f(x: f32): f32 { return g(m, x); }
`,
      call: { fn: 'f', args: [3] },
      want: { refused: ['typeshade TS8074'] },
    },
    readBeforeAndAfter: {
      source: `"use typeshade";
interface P { a: f32 }
let m: P = { a: 0. };
function g(p: P, d: f32): f32 { const r = p.a; m.a = d; return r + p.a; }
export function f(x: f32): f32 { return g(m, x); }
`,
      call: { fn: 'f', args: [3] },
      want: { refused: ['typeshade TS8074'] },
    },
    moduleArray: {
      source: `"use typeshade";
let m: array<f32, 2> = [0., 0.];
function g(p: array<f32, 2>, d: f32): f32 { m[0] = d; return p[0]; }
export function f(x: f32): f32 { return g(m, x); }
`,
      call: { fn: 'f', args: [3] },
      want: { refused: ['typeshade TS8074'] },
    },
    writeAfterLastRead: {
      source: `"use typeshade";
interface P { a: f32 }
let m: P = { a: 0. };
function g(p: P, d: f32): f32 { const r = p.a; m.a = d; return r; }
export function f(x: f32): f32 { m.a = 5.; return g(m, x) + m.a * 10.; }
`,
      call: { fn: 'f', args: [3] },
      want: 35,
    },
    nothingWrites: {
      source: `"use typeshade";
interface P { a: f32 }
let m: P = { a: 0. };
function g(p: P, d: f32): f32 { return p.a + d; }
export function f(x: f32): f32 { m.a = 5.; return g(m, x); }
`,
      call: { fn: 'f', args: [3] },
      want: 8,
    },
  },
} satisfies IssueCase;
