import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function f(i: u32): f32 {
  const xs = new Array<f32>(3).fill(1.);
  return xs[i];
}`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { compiler: [], editor: ['typescript 2322'] },
    },
    asAnArgument: {
      source: `"use typeshade";
function first(a: array<f32, 3>): f32 { return a[0]; }
export function f(x: f32): f32 { return first(new Array<f32>(3).fill(1.)); }`,
      call: { fn: 'f', args: [0] },
      want: 1,
      now: { compiler: [], editor: ['typescript 2345'] },
    },
    constantLength: {
      source: `"use typeshade";
const N = 3;
export function f(i: u32): f32 {
  const xs = new Array<f32>(N).fill(1.);
  return xs[i];
}`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { compiler: [], editor: ['typescript 2322'] },
    },
    vectorElements: {
      source: `"use typeshade";
export function f(i: u32): f32 {
  const xs = new Array<vec2>(3).fill(vec2(1.));
  return xs[i].x;
}`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { compiler: [], editor: ['typescript 2322', 'typescript 2344'] },
      wantByReading: 'TypeScript has no vec2: each element is vec2(1.).',
    },
    arrayFrom: {
      source: `"use typeshade";
export function f(i: u32): f32 {
  const xs = Array.from<f32>({ length: 3 }, () => 1.);
  return xs[i];
}`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { compiler: [], editor: ['typescript 2322', 'typescript 2558'] },
    },
    atModuleScope: {
      source: `"use typeshade";
const xs = new Array<f32>(3).fill(1.);
export function f(i: u32): f32 { return xs[i]; }`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { compiler: [], editor: ['typescript 2322'] },
    },
    productAsTheLength: {
      source: `"use typeshade";
const A = 1;
const B = 3;
export function f(i: u32): f32 { const xs = new Array<f32>(A * B).fill(1.); return xs[i]; }`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { compiler: [], editor: ['typescript 2322'] },
    },
    asAResult: {
      source: `"use typeshade";
function ones(): array<f32, 3> { return new Array<f32>(3).fill(1.); }
export function f(i: u32): f32 { return ones()[i]; }`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { compiler: [], editor: ['typescript 2322'] },
    },
  },
} satisfies IssueCase;
