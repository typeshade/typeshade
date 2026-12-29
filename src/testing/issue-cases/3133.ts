import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    mat2x3: {
      source: `"use typeshade";
export function f(m: mat2x3<f32>): vec3 { return m[0]; }
`,
      want: { refused: [] },
      now: { compiler: [], editor: ['typescript 2315'] },
    },
    mat2x4: {
      source: `"use typeshade";
export function f(m: mat2x4<f32>): vec4 { return m[0]; }
`,
      want: { refused: [] },
      now: { compiler: [], editor: ['typescript 2315'] },
    },
    mat3x2: {
      source: `"use typeshade";
export function f(m: mat3x2<f32>): vec2 { return m[0]; }
`,
      want: { refused: [] },
      now: { compiler: [], editor: ['typescript 2315'] },
    },
    mat3x4: {
      source: `"use typeshade";
export function f(m: mat3x4<f32>): vec4 { return m[0]; }
`,
      want: { refused: [] },
      now: { compiler: [], editor: ['typescript 2315'] },
    },
    mat4x2: {
      source: `"use typeshade";
export function f(m: mat4x2<f32>): vec2 { return m[0]; }
`,
      want: { refused: [] },
      now: { compiler: [], editor: ['typescript 2315'] },
    },
    mat4x3: {
      source: `"use typeshade";
export function f(m: mat4x3<f32>): vec3 { return m[0]; }
`,
      want: { refused: [] },
      now: { compiler: [], editor: ['typescript 2315'] },
    },
  },
} satisfies IssueCase;
