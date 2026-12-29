import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    structElement: {
      source: `"use typeshade";
interface P { x: f32 }

export function f(n: u32): P[] {
  const out = new Array<P>(n).fill({ x: 1. });
  return out;
}
`,
      want: { refused: [] },
      now: { compiler: [], editor: ['typescript 2322', 'typescript 2344'] },
    },
    vectorElement: {
      source: `"use typeshade";
export function f(n: u32): vec2f[] {
  const out = new Array<vec2f>(n).fill(vec2(1., 2.));
  return out;
}
`,
      want: { refused: [] },
      now: { compiler: [], editor: ['typescript 2322', 'typescript 2344'] },
    },
  },
} satisfies IssueCase;
