import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    indexRead: {
      source: `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function both(i: i32): i32 { ga[1] = 60.; ga = [32., 42.]; return i; }
export function t(x: f32): f32 { ga = [1., 2.]; return ga[both(1)]; }`,
      call: { fn: 't', args: [0] },
      want: 60,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    forOfOverTheList: {
      source: `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function both(i: i32): i32 { ga[1] = 60.; ga = [32., 42.]; return i; }
export function t(x: f32): f32 { ga = [1., 2.]; let r = 0.; for (const v of ga) { r = r * 100. + v; both(1); } return r; }`,
      call: { fn: 't', args: [0] },
      want: 160,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    fillWithAValueThatReplaces: {
      source: `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function both(i: i32): i32 { ga[1] = 60.; ga = [32., 42.]; return i; }
export function t(x: f32): f32 { ga = [1., 2.]; ga.fill(f32(both(7))); return ga[0] + ga[1] * 100.; }`,
      call: { fn: 't', args: [0] },
      want: 4232,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    indexOnOnePath: {
      source: `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function both(i: i32): i32 { ga[1] = 60.; ga = [32., 42.]; return i; }
export function t(x: f32): f32 { ga = [1., 2.]; return ga[1 + (x > 9. ? both(0) : 0)]; }`,
      call: { fn: 't', args: [10] },
      want: 60,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    indexesThatNeverMeet: {
      source: `"use typeshade";
interface S { ps: array<f32, 2>; }
let gs: array<S, 2> = [{ ps: [1., 2.] }, { ps: [3., 4.] }];
function repp(i: i32): f32 { gs[i].ps[0] = 8.; gs[i].ps = [7., 7.]; return 1.; }
export function t(x: f32): f32 {
  gs = [{ ps: [1., 2.] }, { ps: [3., 4.] }];
  const k = i32(x) & 1;
  return gs[k].ps[i32(repp(1 - k))];
}`,
      call: { fn: 't', args: [0] },
      want: 2,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    fillReplacedOnSomePaths: {
      source: `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function maybe(x: f32): f32 { if (x > 9.) { ga = [32., 42.]; } return 7.; }
export function t(x: f32): f32 { ga = [1., 2.]; ga.fill(maybe(x)); return ga[0] + ga[1] * 100.; }`,
      call: { fn: 't', args: [3] },
      want: 707,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    indexOnThePathThatDoesNotReplace: {
      source: `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function both(i: i32): i32 { ga[1] = 60.; ga = [32., 42.]; return i; }
export function t(x: f32): f32 { ga = [1., 2.]; return ga[1 + (x > 9. ? both(0) : 0)]; }`,
      call: { fn: 't', args: [3] },
      want: 2,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    forOfWithContinue: {
      source: `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function both(i: i32): i32 { ga[1] = 60.; ga = [32., 42.]; return i; }
export function t(x: f32): f32 { ga = [1., 2.]; let r = 0.; for (const v of ga) { if (v < 1.5) { continue; } r += v; both(1); } return r; }`,
      call: { fn: 't', args: [0] },
      want: 2,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    fillReplacedOnTheTakenPath: {
      source: `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function maybe(x: f32): f32 { if (x > 9.) { ga = [32., 42.]; } return 7.; }
export function t(x: f32): f32 { ga = [1., 2.]; ga.fill(maybe(x)); return ga[0] + ga[1] * 100.; }`,
      call: { fn: 't', args: [10] },
      want: 4232,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    laterArgumentThatMayReplace: {
      source: `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function both(i: i32): i32 { ga[1] = 60.; ga = [32., 42.]; return i; }
function two(a: array<f32, 2>, b: i32): f32 { return a[1] + f32(b); }
export function t(x: f32): f32 { ga = [1., 2.]; return two(ga, x > 9. ? both(1) : 1); }`,
      call: { fn: 't', args: [3] },
      want: 3,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
