import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    optional: {
      source: `"use typeshade";
interface P { k: f32; }
function rd(p: P): f32 { return p.k; }
function bump(p: P): f32 { p.k += 2.; return p.k; }
export function f(): f32 {
  const p: P = { k: 1. };
  const g: (p: P, i?: f32) => f32 = rd;
  return g(p, bump(p));
}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(f(), 0., 0., 1.);
}
`,
      call: { fn: 'f', args: [] },
      want: 3,
      now: { value: [1] },
    },
    rest: {
      source: `"use typeshade";
interface P { k: f32; }
function rd(p: P): f32 { return p.k; }
function bump(p: P): f32 { p.k += 2.; return p.k; }
export function f(): f32 {
  const p: P = { k: 1. };
  const g: (p: P, ...x: f32[]) => f32 = rd;
  return g(p, bump(p));
}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(f(), 0., 0., 1.);
}
`,
      call: { fn: 'f', args: [] },
      want: 3,
      now: { value: [1] },
    },
  },
} satisfies IssueCase;
