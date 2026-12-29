import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    negatedShiftConstant: {
      source: `"use typeshade";
const M = 1 << 31;
export function t(): f32 { return f32(-M); }`,
      call: { fn: 't', args: [] },
      want: { refused: ['typeshade TS8003'] },
    },
    doubledShiftConstant: {
      source: `"use typeshade";
const M = 1 << 31;
export function t(): f32 { return f32(M * 2); }`,
      call: { fn: 't', args: [] },
      want: { refused: ['typeshade TS8003'] },
    },
    chainReturn: {
      source: `"use typeshade";
const K1 = 1 << 30;
const K2 = K1 * 2;
export function t(): i32 { return K2; }`,
      call: { fn: 't', args: [] },
      want: { refused: ['typeshade TS8003'] },
    },
    chainDivision: {
      source: `"use typeshade";
const K1 = 1 << 30;
const K2 = K1 * 2;
export function t(): i32 { return K2 / 4; }`,
      call: { fn: 't', args: [] },
      want: { refused: ['typeshade TS8003'] },
    },
    moduleOrTree: {
      source: `"use typeshade";
const K = ((1|2)/2) | 0;
export function t(): i32 { return K; }`,
      call: { fn: 't', args: [] },
      want: 1,
    },
    chainSumDivision: {
      source: `"use typeshade";
const K1 = 1 << 30;
export function t(): i32 { return (K1 * 2 + 3) / 3; }`,
      call: { fn: 't', args: [] },
      want: { refused: ['typeshade TS8003'] },
    },
    shiftConstantPlusOne: {
      source: `"use typeshade";
const M = 1 << 31;
export function t(): f32 { return f32(M + 1); }`,
      call: { fn: 't', args: [] },
      want: -2147483648,
    },
    moduleQuotient: {
      source: `"use typeshade";
const K = (1|2)/2;
export function t(): f32 { return K; }`,
      call: { fn: 't', args: [] },
      want: { refused: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
