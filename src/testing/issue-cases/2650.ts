import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
type V = vec2;
type B = V;
function g<V>(v: V, u: B): f32 { return u.x; }
export function h(x: f32): f32 { return g(x, vec2(x, x)); }
`,
      call: { fn: 'h', args: [2.5] },
      want: 2.5,
      now: {
        compiler: ['typeshade TS8003', 'typeshade TS8022'],
        editor: ['typeshade TS8003', 'typeshade TS8022'],
      },
      wantByReading: "TypeScript has no vec2: B is the module's V, vec2, so u.x is x.",
    },
    arrayOfAlias: {
      source: `"use typeshade";
type V = vec2;
type B = V;
function g<V>(v: V, u: array<B, 2>): f32 { return u[0].x; }
export function h(x: f32): f32 { return g(x, array<B, 2>(vec2(x, x), vec2(x, x))); }
`,
      call: { fn: 'h', args: [2.5] },
      want: 2.5,
      now: {
        compiler: ['typeshade TS8003', 'typeshade TS8022'],
        editor: ['typeshade TS8003', 'typeshade TS8022'],
      },
      wantByReading: "TypeScript has no vec2: B is the module's V, vec2, so u[0].x is x.",
    },
  },
} satisfies IssueCase;
