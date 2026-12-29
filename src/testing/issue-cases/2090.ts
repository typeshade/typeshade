import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    helperResult: {
      source: `"use typeshade";
type L = location<3, vec4>;
function h(): L { return vec4(1.); }
export function t(x: f32): f32 { return h().x + x; }`,
      call: { fn: 't', args: [1] },
      want: 2,
      wantByReading:
        'TypeScript has no vec4; by Rule 6.6 an alias with no options means its value type, so h() is a vec4 of ones and the sum is 2.',
    },
    unionEntryResult: {
      source: `"use typeshade";
type P = builtin<"position", { invariant: true }>;
@vertex export function vs(): P | vec4 { return vec4(0.); }`,
      want: { refused: ['typeshade TS8028'] },
    },
    helperResultWithOptions: {
      source: `"use typeshade";
type P = builtin<"position", { invariant: true }>;
function h(): P { return vec4(1.); }
export function t(x: f32): f32 { return h().x + x; }`,
      call: { fn: 't', args: [1] },
      want: { refused: ['typeshade TS8028'] },
    },
    localWithOptions: {
      source: `"use typeshade";
type L = location<3, vec4, { interpolate: "flat" }>;
export function t(x: f32): f32 { let v: L = vec4(x); return v.x; }`,
      call: { fn: 't', args: [1] },
      want: { refused: ['typeshade TS8028'] },
    },
    intersectionEntryResult: {
      source: `"use typeshade";
type P = builtin<"position", { invariant: true }>;
@vertex export function vs(): P & vec4 { return vec4(0.); }`,
      want: { refused: ['typeshade TS8002'] },
    },
    arrayEntryResult: {
      source: `"use typeshade";
type P = builtin<"position", { invariant: true }>;
@vertex export function vs(): P[] { return [vec4(0.)]; }`,
      want: { refused: ['typeshade TS8020'] },
    },
  },
} satisfies IssueCase;
