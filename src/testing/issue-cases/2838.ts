import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
type P = { a: P[] }[];
export function h(x: f32): f32 { return x; }
`,
      want: { refused: [] },
      now: { throws: 'Maximum call stack size exceeded.' },
    },
    classArgument: {
      source: `"use typeshade";
class C<T> { c: T; }
type P = C<{ a: P }>;
export function h(x: f32): f32 { return x; }
`,
      want: { refused: [] },
      now: { throws: 'Maximum call stack size exceeded.' },
    },
    ownDefault: {
      source: `"use typeshade";
class C<T = C> { c: T; }
export function h(x: f32): f32 { return x; }
`,
      want: { refused: 'any' },
      now: { throws: 'Maximum call stack size exceeded.' },
    },
    valueOfTheType: {
      source: `"use typeshade";
type P = { a: P[] }[];
export function h(x: P): f32 { return 1.; }
`,
      want: { refused: 'any' },
      now: { throws: 'Maximum call stack size exceeded.' },
    },
  },
} satisfies IssueCase;
