import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    matrixOfDoubles: {
      source: `"use typeshade";
export function k(a: mat3<f64, f64>): f64 { return a[0].x; }`,
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2707'] },
    },
    matrixOfFloats: {
      source: `"use typeshade";
export function k(a: mat3<f32, f32>): f32 { return a[0].x; }`,
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2707'] },
    },
    array: {
      source: `"use typeshade";
export function k(a: array<f32, 3, 4>): f32 { return a[0]; }`,
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2707'] },
    },
    vector: {
      source: `"use typeshade";
export function k(a: vec3<f32, f32>): f32 { return a.x; }`,
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2315'] },
    },
  },
} satisfies IssueCase;
