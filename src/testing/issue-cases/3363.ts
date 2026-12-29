import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
declare const k: uniform<f32>;
type F = (x: f32) => f32;
type G = (x: f32, y: f32) => f32;
function h(u: f32 | vec2): f32 { return typeof u === "number" ? u : u.x; }
@fragment
export function fs(): vec4 {
  const u: f32 | vec2 = k;
  let f: F = (x: f32): f32 => h(u);
  if (k > 1.) { f = (x: f32): f32 => x; }
  let g: G = (x: f32, y: f32): f32 => x;
  if (k > 2.) { g = (x: f32, y: f32): f32 => y; }
  return vec4(f(1.) + g(1., 2.));
}`,
      want: { refused: [] },
    },
    called: {
      source: `"use typeshade";
type F = (x: f32) => f32;
type G = (x: f32, y: f32) => f32;
function h(u: f32 | vec2): f32 { return typeof u === "number" ? u : u.x; }
export function t(k: f32): f32 {
  const u: f32 | vec2 = k;
  let f: F = (x: f32): f32 => h(u);
  if (k > 1.) { f = (x: f32): f32 => x; }
  let g: G = (x: f32, y: f32): f32 => x;
  if (k > 2.) { g = (x: f32, y: f32): f32 => y; }
  return f(1.) + g(1., 2.);
}`,
      call: { fn: 't', args: [1] },
      want: 2,
    },
    calledWithBothReplaced: {
      source: `"use typeshade";
type F = (x: f32) => f32;
type G = (x: f32, y: f32) => f32;
function h(u: f32 | vec2): f32 { return typeof u === "number" ? u : u.x; }
export function t(k: f32): f32 {
  const u: f32 | vec2 = k;
  let f: F = (x: f32): f32 => h(u);
  if (k > 1.) { f = (x: f32): f32 => x; }
  let g: G = (x: f32, y: f32): f32 => x;
  if (k > 2.) { g = (x: f32, y: f32): f32 => y; }
  return f(1.) + g(1., 2.);
}`,
      call: { fn: 't', args: [3] },
      want: 3,
    },
  },
} satisfies IssueCase;
