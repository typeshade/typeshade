import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    argument: {
      source: `"use typeshade";
interface S { v: f32 }
let gs: array<S, 2> = [{ v: 1. }, { v: 2. }];
function rep(i: i32): i32 { gs = [{ v: 5. }, { v: 6. }]; return i; }
function takes(s: S): f32 { return s.v; }
export function a(x: f32): f32 { gs = [{ v: 1. }, { v: 2. }]; return takes(gs[rep(1)]); }
export function b(x: f32): f32 { gs = [{ v: 1. }, { v: 2. }]; const q = gs[rep(1)]; return q.v; }
`,
      call: { fn: 'a', args: [0] },
      want: 2,
      now: { value: [6] },
    },
    secondName: {
      source: `"use typeshade";
interface S { v: f32 }
let gs: array<S, 2> = [{ v: 1. }, { v: 2. }];
function rep(i: i32): i32 { gs = [{ v: 5. }, { v: 6. }]; return i; }
function takes(s: S): f32 { return s.v; }
export function a(x: f32): f32 { gs = [{ v: 1. }, { v: 2. }]; return takes(gs[rep(1)]); }
export function b(x: f32): f32 { gs = [{ v: 1. }, { v: 2. }]; const q = gs[rep(1)]; return q.v; }
`,
      call: { fn: 'b', args: [0] },
      want: 2,
      now: { value: [6] },
    },
  },
} satisfies IssueCase;
