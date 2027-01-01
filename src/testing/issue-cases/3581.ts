import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
interface P { a: f32 }
export function f(x: f32): f32 {
  let g: P = { a: 1. };
  const s = <P>g;
  g = { a: 7. };
  return s.a;
}
`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { value: [7] },
    },
    replacedByACall: {
      source: `"use typeshade";
interface P { a: f32 }
let g: P = { a: 1. };
function r(): void { g = { a: 7. }; }
export function f(x: f32): f32 {
  g = { a: 1. };
  const s = <P>g;
  r();
  return s.a;
}
`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { value: [7] },
    },
    receiver: {
      source: `"use typeshade";
let g: array<f32, 2> = [1., 2.];
function r(): f32 { g = [5., 7.]; return 0.; }
export function f(x: f32): f32 {
  g = [1., 2.];
  return (<array<f32, 2>>g).reduce((s, e) => s + e, r());
}
`,
      call: { fn: 'f', args: [1] },
      want: 3,
      now: { value: [12] },
    },
    heldFunction: {
      source: `"use typeshade";
interface P { a: f32 }
let g: P = { a: 1. };
function r(): void { g = { a: 7. }; }
export function f(x: f32): f32 {
  g = { a: 1. };
  const s = g;
  const k = <() => void>r;
  k();
  return s.a;
}
`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { value: [7] },
    },
  },
} satisfies IssueCase;
