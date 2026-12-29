import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function t(x: f32): f32 { return Math.round(2.5); }`,
      call: { fn: 't', args: [0] },
      want: 3,
      now: { value: [2] },
    },
    half: {
      source: `"use typeshade";
export function t(x: f32): f32 { return Math.round(0.5); }`,
      call: { fn: 't', args: [0] },
      want: 1,
      now: { value: [0] },
    },
    atRunTime: {
      source: `"use typeshade";
export function t(x: f32): f32 { return Math.round(x); }`,
      call: { fn: 't', args: [2.5] },
      want: 3,
      now: { value: [2] },
    },
    doubleAtRunTime: {
      source: `"use typeshade";
export function t(x: f32): f32 { const d: f64 = f64(x); return f32(Math.round(d)); }`,
      call: { fn: 't', args: [2.5] },
      want: 3,
      now: { value: [2] },
      wantByReading: 'TypeScript has no f64 or f32 conversion here: ECMAScript rounds 2.5 up to 3.',
    },
  },
} satisfies IssueCase;
