import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    fragment: {
      source: `"use typeshade";
@fragment export function fs(uv: location<0, vec2>): (x: f32) => f32 { return (x: f32): f32 => x; }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: [] },
    },
    alias: {
      source: `"use typeshade";
type F = (x: f32) => f32;
@fragment export function fs(uv: location<0, vec2>): F { return (x) => x; }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: [] },
    },
    vertex: {
      source: `"use typeshade";
@vertex export function vs(i: builtin<'vertex_index'>): (x: f32) => f32 { return (x: f32): f32 => x; }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: [] },
    },
  },
} satisfies IssueCase;
