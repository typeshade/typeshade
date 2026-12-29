import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    dpdxCoarseConstant: {
      source: `"use typeshade";
const K: f32 = dpdxCoarse(1.);
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(K, 0., 0., 1.); }
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: [], editor: [] },
    },
    dpdxFineConstant: {
      source: `"use typeshade";
const K: f32 = dpdxFine(1.);
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(K, 0., 0., 1.); }
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: [], editor: [] },
    },
    dpdyCoarseConstant: {
      source: `"use typeshade";
const K: f32 = dpdyCoarse(1.);
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(K, 0., 0., 1.); }
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: [], editor: [] },
    },
    dpdyFineConstant: {
      source: `"use typeshade";
const K: f32 = dpdyFine(1.);
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(K, 0., 0., 1.); }
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: [], editor: [] },
    },
    fwidthCoarseConstant: {
      source: `"use typeshade";
const K: f32 = fwidthCoarse(1.);
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(K, 0., 0., 1.); }
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: [], editor: [] },
    },
    fwidthFineConstant: {
      source: `"use typeshade";
const K: f32 = fwidthFine(1.);
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(K, 0., 0., 1.); }
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: [], editor: [] },
    },
    moduleVariable: {
      source: `"use typeshade";
let g: f32 = dpdxCoarse(1.);
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(g, 0., 0., 1.); }
`,
      want: { refused: ['typeshade TS8033'] },
      now: { compiler: [], editor: [] },
    },
  },
} satisfies IssueCase;
