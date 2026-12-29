import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
const f32 = 3.;
export function g(): f32 { return f32(2.); }
`,
      want: { refused: ['typeshade TS8004'] },
    },
    moduleConstBuiltin: {
      source: `"use typeshade";
const fract = 3.;
export function g(): f32 { return fract(2.5); }
`,
      want: { refused: ['typeshade TS8004'] },
    },
    localConstBuiltin: {
      source: `"use typeshade";
export function g(): f32 { const fract = 3.; return fract(2.5); }
`,
      want: { refused: ['typeshade TS8004'] },
    },
    parameterBuiltin: {
      source: `"use typeshade";
export function g(fract: f32): f32 { return fract(2.5); }
`,
      want: { refused: ['typeshade TS8004'] },
    },
    parameterCast: {
      source: `"use typeshade";
export function g(f32: f32): f32 { return f32(2.); }
`,
      want: { refused: ['typeshade TS8004'] },
    },
    moduleLetBuiltin: {
      source: `"use typeshade";
let sqrt: f32 = 3.;
export function g(): f32 { return sqrt(4.); }
`,
      want: { refused: ['typeshade TS8004'] },
    },
    vectorConstructor: {
      source: `"use typeshade";
const vec3 = 3.;
export function g(): f32 { return vec3(2.).x; }
`,
      want: { refused: ['typeshade TS8004'] },
    },
    fieldOfTheName: {
      source: `"use typeshade";
class A { fract: f32 = 3.; }
export function g(): f32 { const a = new A(); return a.fract + fract(2.5); }
`,
      call: { fn: 'g', args: [] },
      want: 3.5,
      wantByReading:
        'TypeScript has no fract here: the field does not hide the builtin, so the sum is 3 and the fraction 0.5.',
    },
  },
} satisfies IssueCase;
