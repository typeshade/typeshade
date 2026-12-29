import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class Box<T extends vec2> { constructor(public v: T) {} }
export function h(x: f32): f32 { const b = new Box<f32>(x); return b.v; }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2344'] },
    },
  },
} satisfies IssueCase;
