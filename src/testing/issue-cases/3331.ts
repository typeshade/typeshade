import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reportedRead: {
      source: `"use typeshade";
let G = 7.;
function m(p: f32, v: f32): f32 { return p + v + G; }
export function k(a: array<f32>, out: array<f32>): void {
  const f = (G: f32): f32 => a.reduce(m, G);
  out[0] = f(1.);
}
`,
      want: { refused: [] },
    },
    reportedWrite: {
      source: `"use typeshade";
let G = 7.;
function w(v: f32): void { G += v; }
export function k(a: array<f32>, out: array<f32>): void {
  a.forEach((G, i) => { a.forEach(w); out[i] = G; });
  out[3] = G;
}
`,
      want: { refused: [] },
    },
    readOfAFixedArray: {
      source: `"use typeshade";
let G = 7.;
function m(p: f32, v: f32): f32 { return p + v + G; }
export function h(x: f32): f32 {
  const a = [3., 1., 2.];
  const f = (G: f32): f32 => a.reduce(m, G);
  return f(x);
}
`,
      call: { fn: 'h', args: [1] },
      want: 28,
    },
    writeOfAFixedArray: {
      source: `"use typeshade";
let G = 7.;
function w(v: f32): void { G += v; }
export function h(x: f32): f32 {
  const a = [3., 1., 2.];
  let out = 0.;
  a.forEach((G) => { a.forEach(w); out = out * 10. + G; });
  return out + G * x;
}
`,
      call: { fn: 'h', args: [1000] },
      want: 25312,
    },
    parameterOfAMethod: {
      source: `"use typeshade";
let G = 7.;
class C { v: f32 = G; r: f32; constructor(G: f32) { this.r = G; } }
function m(p: f32, v: f32): f32 { return p + v + G; }
function g(G: f32): f32 { const a = [1., 2.]; return a.reduce(m, G) + new C(G).v; }
export function h(x: f32): f32 { return g(x); }
`,
      call: { fn: 'h', args: [1] },
      want: 25,
    },
  },
} satisfies IssueCase;
