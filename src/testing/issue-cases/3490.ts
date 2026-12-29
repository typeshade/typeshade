import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    direct: {
      source: `"use typeshade";
interface A { kind: "a"; v: f32; }
interface B { kind: "b"; w: f32; }
type S = A | B;
function read(s: S, i: f32): f32 { return s.kind === "a" ? s.v : s.w; }
function write(s: S): f32 { if (s.kind === "a") { s.v = 8.; } return 1.; }
export function f(): f32 {
  const a: S = { kind: "a", v: 1. };
  return read(a, write(a));
}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(f(), 0., 0., 1.);
}
`,
      call: { fn: 'f', args: [] },
      want: 8,
      now: { value: [1] },
    },
    heldOptional: {
      source: `"use typeshade";
interface A { kind: "a"; v: f32; }
interface B { kind: "b"; w: f32; }
type S = A | B;
function read(s: S): f32 { return s.kind === "a" ? s.v : s.w; }
function write(s: S): f32 { if (s.kind === "a") { s.v = 8.; } return 1.; }
export function f(): f32 {
  const a: S = { kind: "a", v: 1. };
  const g: (s: S, i?: f32) => f32 = read;
  return g(a, write(a));
}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(f(), 0., 0., 1.);
}
`,
      call: { fn: 'f', args: [] },
      want: 8,
      now: { value: [1] },
    },
    heldFewer: {
      source: `"use typeshade";
interface A { kind: "a"; v: f32; }
interface B { kind: "b"; w: f32; }
type S = A | B;
function read(s: S): f32 { return s.kind === "a" ? s.v : s.w; }
function write(s: S): f32 { if (s.kind === "a") { s.v = 8.; } return 1.; }
export function f(): f32 {
  const a: S = { kind: "a", v: 1. };
  const h = read;
  const g: (s: S, i: f32) => f32 = h;
  return g(a, write(a));
}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(f(), 0., 0., 1.);
}
`,
      call: { fn: 'f', args: [] },
      want: 8,
      now: { value: [1] },
    },
  },
} satisfies IssueCase;
