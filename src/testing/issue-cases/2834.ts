import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
type P = P[] | f32;
export function h(x: P): f32 { return 1.; }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: [] },
    },
    tuple: {
      source: `"use typeshade";
type P = [P, f32] | f32;
export function h(x: P): f32 { return 1.; }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: [] },
    },
    objectMember: {
      source: `"use typeshade";
type P = { a: P } | f32;
export function h(x: P): f32 { return 1.; }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: [] },
    },
    keyofItself: {
      source: `"use typeshade";
type P = keyof P | f32;
export function h(x: P): f32 { return 1.; }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2456'] },
    },
    indexedAccess: {
      source: `"use typeshade";
type P = P["a"] | f32;
export function h(x: P): f32 { return 1.; }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2456'] },
    },
    conditional: {
      source: `"use typeshade";
type P = (f32 extends P ? f32 : i32) | f32;
export function h(x: P): f32 { return 1.; }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2456'] },
    },
  },
} satisfies IssueCase;
