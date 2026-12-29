import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class B { static K: f32 = 7.; v: f32 = 0.; }
class A extends B { }
const Z: f32 = A.K * 2.;
export function h(x: f32): f32 { return Z; }`,
      call: { fn: 'h', args: [1] },
      want: 14,
    },
    staticThisK: {
      source: `"use typeshade";
class B { static K: f32 = 7.; v: f32 = 0.; }
class A extends B { static Z: f32 = this.K * 2.; }
export function h(x: f32): f32 { return A.Z; }`,
      call: { fn: 'h', args: [1] },
      want: 14,
    },
    staticInheritedName: {
      source: `"use typeshade";
class B { static K: f32 = 7.; v: f32 = 0.; }
class A extends B { static Z: f32 = A.K * 2.; }
export function h(x: f32): f32 { return A.Z; }`,
      call: { fn: 'h', args: [1] },
      want: 14,
    },
    moduleLet: {
      source: `"use typeshade";
class B { static K: f32 = 7.; v: f32 = 0.; }
class A extends B { }
let Z: f32 = A.K * 2.;
export function h(x: f32): f32 { return Z; }`,
      call: { fn: 'h', args: [1] },
      want: 14,
    },
  },
} satisfies IssueCase;
