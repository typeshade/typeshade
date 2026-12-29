import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    startValueReplacesArray: {
      source: `"use typeshade";
interface W { a: array<f32, 2> }
let ga: array<f32, 2> = [1., 2.];
let gw: array<W, 2> = [{ a: [1., 2.] }, { a: [3., 4.] }];
function rep(): f32 { ga = [31., 41.]; return 0.; }
function rw(i: i32): i32 { gw = [{ a: [5., 6.] }, { a: [7., 8.] }]; return i; }
export function a(x: f32): f32 { ga = [1., 2.]; return ga.reduce((s, x) => s + x, rep()); }
export function b(x: f32): f32 { return gw[rw(1)].a.map((x) => x)[0]; }
`,
      call: { fn: 'a', args: [0] },
      want: 3,
      now: { value: [72] },
    },
    receiverIndexReplacesArray: {
      source: `"use typeshade";
interface W { a: array<f32, 2> }
let ga: array<f32, 2> = [1., 2.];
let gw: array<W, 2> = [{ a: [1., 2.] }, { a: [3., 4.] }];
function rep(): f32 { ga = [31., 41.]; return 0.; }
function rw(i: i32): i32 { gw = [{ a: [5., 6.] }, { a: [7., 8.] }]; return i; }
export function a(x: f32): f32 { ga = [1., 2.]; return ga.reduce((s, x) => s + x, rep()); }
export function b(x: f32): f32 { return gw[rw(1)].a.map((x) => x)[0]; }
`,
      call: { fn: 'b', args: [0] },
      want: 3,
      now: { value: [7] },
    },
  },
} satisfies IssueCase;
