import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    bucket: {
      source: `"use typeshade";
export function angle(x: f32): f32 { return atan2(f32(i32(x)), -1.); }
export function bucket(x: f32): i32 { return i32(x); }
`,
      call: { fn: 'bucket', args: [-0.5] },
      want: 0,
      now: { value: [-0] },
    },
    angle: {
      source: `"use typeshade";
export function angle(x: f32): f32 { return atan2(f32(i32(x)), -1.); }
export function bucket(x: f32): i32 { return i32(x); }
`,
      call: { fn: 'angle', args: [-0.5] },
      want: 3.1415927410125732,
      now: { value: [-3.1415927410125732] },
      wantByReading:
        'TypeScript has no atan2 here; an i32 has no negative zero, so the conversion of -0.5 is 0.',
    },
    reciprocal: {
      source: `"use typeshade";
export function t(x: f32): f32 { return 1. / f32(i32(x)) > 0. ? 1. : 2.; }
`,
      call: { fn: 't', args: [-0.5] },
      want: 1,
      now: { value: [2] },
    },
    vectorSource: {
      source: `"use typeshade";
export function t(x: f32): f32 { return 1. / f32(vec2i(vec2(x, 1.)).x) > 0. ? 1. : 2.; }
`,
      call: { fn: 't', args: [-0.5] },
      want: 1,
      now: { value: [2] },
      wantByReading:
        'TypeScript has no vec2i here; an i32 has no negative zero, so the conversion of -0.5 is 0.',
    },
    f64Source: {
      source: `"use typeshade";
export function t(x: f32): f32 { return 1. / f32(i32(f64(x))) > 0. ? 1. : 2.; }
`,
      call: { fn: 't', args: [-0.5] },
      want: 1,
      now: { value: [2] },
      wantByReading:
        'TypeScript has no f64 here; an i32 has no negative zero, so the conversion of -0.5 is 0.',
    },
  },
} satisfies IssueCase;
