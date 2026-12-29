import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    localConstBound: {
      source: `"use typeshade";
const BIG = 16777216;
export function t(): f32 {
  let a = 0.;
  const end = BIG + 4;
  for (let j = f32(16777216); j < end; j++) { a += 1.; }
  return a;
}`,
      want: { refused: ['typeshade TS8007'] },
    },
    f64ModuleStep: {
      source: `"use typeshade";
const B: f64 = 1;
export function t(): f32 {
  let a = 0.;
  for (let j = f64(3); j < 8; j -= B) { a += 1.; }
  return a;
}`,
      want: { refused: ['typeshade TS8007'] },
      now: { compiler: [], editor: [] },
    },
    remainderUpdate: {
      source: `"use typeshade";
export function t(): f32 {
  let a = 0.;
  for (let j = f32(1); j < 8; j %= 2) { a += 1.; }
  return a;
}`,
      want: { refused: ['typeshade TS8007'] },
      now: { compiler: [], editor: [] },
    },
    timesOneUpdate: {
      source: `"use typeshade";
export function t(): f32 {
  let a = 0.;
  for (let j = f32(1); j < 8; j = j * 1) { a += 1.; }
  return a;
}`,
      want: { refused: ['typeshade TS8007'] },
      now: { compiler: [], editor: [] },
    },
    capturedConstBound: {
      source: `"use typeshade";
const BIG = 16777216;
export function t(): f32 {
  let a = 0.;
  const end = BIG + 4;
  const g = (): f32 => f32(end);
  for (let j = f32(16777216); j < end; j++) { a += 1.; }
  return a + g();
}`,
      want: { refused: ['typeshade TS8007'] },
    },
    roundedModuleBound: {
      source: `"use typeshade";
const BIG = 16777216;
const f = f32(BIG) + 1 + 3;
export function t(): f32 {
  let a = 0.;
  for (let j = f32(16777216); j < f; j++) { a += 1.; }
  return a;
}`,
      want: { refused: ['typeshade TS8007'] },
    },
  },
} satisfies IssueCase;
