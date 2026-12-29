import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    slice: {
      source: `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
export function f(x: f32): f32 { ga = [1., 2.]; ga.slice().fill(9.); return ga[0]; }`,
      call: { fn: 'f', args: [0] },
      want: 1,
      now: { value: [9] },
    },
    structuredCloneOfAModuleList: {
      source: `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
export function f(x: f32): f32 { ga = [1., 2.]; structuredClone(ga).fill(9.); return ga[0]; }`,
      call: { fn: 'f', args: [0] },
      want: 1,
      now: { value: [9] },
    },
    structuredCloneOfALocalList: {
      source: `"use typeshade";
export function f(x: f32): f32 { const ls = [x, 2.]; structuredClone(ls).fill(9.); return ls[0]; }`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { value: [9] },
    },
    structuredCloneOfAField: {
      source: `"use typeshade";
interface P { k: array<f32, 2> }
let gp: P = { k: [1., 2.] };
export function f(x: f32): f32 { gp = { k: [x, 2.] }; structuredClone(gp.k).fill(9.); return gp.k[0]; }`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { value: [9] },
    },
  },
} satisfies IssueCase;
