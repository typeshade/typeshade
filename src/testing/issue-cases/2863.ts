import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
namespace N { const g = (y: f32): f32 => y; export function p(): f32 { return g(1.); } }
namespace N { const g = (y: f32): f32 => y * 7.; export function q(): f32 { return g(1.); } }
export function h(x: f32): f32 { return N.p() + N.q() * 10.; }
`,
      call: { fn: 'h', args: [0] },
      want: 71,
    },
    genericFunctions: {
      source: `"use typeshade";
namespace N { const g = <T extends f32>(y: T): f32 => y; export function p(): f32 { return g(1.); } }
namespace N { const g = <T extends f32>(y: T): f32 => y * 7.; export function q(): f32 { return g(1.); } }
export function h(x: f32): f32 { return N.p() + N.q() * 10.; }`,
      call: { fn: 'h', args: [1] },
      want: 71,
    },
    functionsThatTakeAFunction: {
      source: `"use typeshade";
namespace N { const g = (k: () => f32): f32 => k(); export function p(): f32 { return g(() => 1.); } }
namespace N { const g = (k: () => f32): f32 => k() * 7.; export function q(): f32 { return g(() => 1.); } }
export function h(x: f32): f32 { return N.p() + N.q() * 10.; }`,
      call: { fn: 'h', args: [1] },
      want: 71,
    },
  },
} satisfies IssueCase;
