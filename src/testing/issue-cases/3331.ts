import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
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
