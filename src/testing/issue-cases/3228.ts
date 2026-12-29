import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    equal: {
      source: `"use typeshade";
export function t(x: f32): f32 { return 0.1 + 0.2 === 0.3 ? 1. : 0.; }`,
      call: { fn: 't', args: [0] },
      want: 0,
      now: { value: [1] },
    },
    notEqual: {
      source: `"use typeshade";
export function t(x: f32): f32 { return 0.1 + 0.2 !== 0.3 ? 1. : 0.; }`,
      call: { fn: 't', args: [0] },
      want: 1,
      now: { value: [0] },
    },
    product: {
      source: `"use typeshade";
export function t(x: f32): f32 { return 0.1 * 3. === 0.3 ? 1. : 0.; }`,
      call: { fn: 't', args: [0] },
      want: 0,
      now: { value: [1] },
    },
    quotient: {
      source: `"use typeshade";
export function t(x: f32): f32 { return 0.7 / 0.1 === 7. ? 1. : 0.; }`,
      call: { fn: 't', args: [0] },
      want: 0,
      now: { value: [1] },
    },
  },
} satisfies IssueCase;
