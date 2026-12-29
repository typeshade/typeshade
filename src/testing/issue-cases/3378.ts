import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
declare const k: override<f32, 2.>;
@fragment export function fs(): vec4 { return vec4(k, 0., 0., 1.); }`,
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2314'] },
    },
  },
} satisfies IssueCase;
