import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export class C { a: f32 = 1.; m(c: vec3): f32; }
export function f(x: f32): f32 { const c = new C(); return c.a; }`,
      call: { fn: 'f', args: [0] },
      want: { refused: ['typeshade TS8020'] },
      now: { compiler: [], editor: ['typescript 2391'] },
    },
    signatureApart: {
      source: `"use typeshade";
function f(): f32;
const q = 1.;
function f(): f32 { return q; }
export function t(x: f32): f32 { return f(); }`,
      call: { fn: 't', args: [0] },
      want: { refused: ['typeshade TS8020'] },
      now: { compiler: [], editor: ['typescript 2391'] },
    },
  },
} satisfies IssueCase;
