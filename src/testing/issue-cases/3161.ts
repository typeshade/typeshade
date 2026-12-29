import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    slice: {
      source: `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
const n: override<u32> = 2;
let w: workgroup<array<f32, n>>;
@compute([1]) export function main(): void { const m = w.slice(); w[0] = 9.; out[0] = m[0]; }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: [] },
    },
    structuredClone: {
      source: `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
const n: override<u32> = 2;
let w: workgroup<array<f32, n>>;
@compute([1]) export function main(): void { const m = structuredClone(w); m[0] = 7.; out[0] = w[0]; }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: [] },
    },
    listPattern: {
      source: `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
const n: override<u32> = 2;
let w: workgroup<array<f32, n>>;
@compute([1]) export function main(): void { let a = 0.; [a] = w; out[0] = a; }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: [] },
    },
    wholeAssignment: {
      source: `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
const n: override<u32> = 2;
let w: workgroup<array<f32, n>>;
@compute([1]) export function main(): void { w = [3., 4.]; out[0] = w[1]; }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: [] },
    },
  },
} satisfies IssueCase;
