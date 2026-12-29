import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
namespace T { export namespace In { export const D: f32 = 1.; } }
export function f(x: f32): f32 { return x * T.In.D; }`,
      call: { fn: 'f', args: [3] },
      want: 3,
    },
    dottedThreeDeep: {
      source: `"use typeshade";
namespace T.In { export const D: f32 = 2.; export namespace Z { export const E: f32 = 5.; } }
export function f(x: f32): f32 { return x * T.In.D + T.In.Z.E; }`,
      call: { fn: 'f', args: [3] },
      want: 11,
    },
  },
} satisfies IssueCase;
