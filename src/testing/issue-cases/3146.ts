import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
interface P { k: f32; }
function setr(p: P): f32 { p.k = 9.; return p.k; }
function aq(p: P, g: (p: P, i: f32) => f32): f32 { return g(p, 1.); }
export function f(): f32 {
  const p: P = { k: 1. };
  const h = setr;
  return aq(p, h);
}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(f(), 0., 0., 1.);
}
`,
      call: { fn: 'f', args: [] },
      want: 9,
    },
    writtenObjectReadAfter: {
      source: `"use typeshade";
interface P { k: f32; }
function setr(p: P): f32 { p.k = 9.; return p.k; }
function aq(p: P, g: (p: P, i: f32) => f32): f32 { return g(p, 1.); }
export function f(): f32 {
  const p: P = { k: 1. };
  const h = setr;
  return aq(p, h) + p.k * 10.;
}
`,
      call: { fn: 'f', args: [] },
      want: 99,
    },
  },
} satisfies IssueCase;
