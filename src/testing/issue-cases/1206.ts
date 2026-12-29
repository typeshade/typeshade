import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
@vertex export function vs(): builtin<"position", { bogus: true }> { return vec4(0.); }`,
      want: { refused: ['typeshade TS8028'] },
    },
    invariantNotTrue: {
      source: `"use typeshade";
@vertex export function vs(): builtin<"position", vec4, { invariant: 1 }> { return vec4(0.); }`,
      want: { refused: ['typeshade TS8028'] },
      now: {
        compiler: ['typeshade TS8028'],
        editor: ['typescript 2344', 'typeshade TS8028'],
      },
    },
    extraTypeArgument: {
      source: `"use typeshade";
@vertex export function vs(): builtin<"position", { invariant: true }, f32> { return vec4(0.); }`,
      want: { refused: ['typeshade TS8028'] },
      now: { compiler: [], editor: ['typescript 2559'] },
    },
    typeWhereOptionsStand: {
      source: `"use typeshade";
@vertex export function vs(): builtin<"position", vec4, f32> { return vec4(0.); }`,
      want: { refused: ['typeshade TS8028'] },
    },
  },
} satisfies IssueCase;
