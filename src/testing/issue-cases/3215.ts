import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function g<T extends f32>(v: T): f32 { return abs(v); }
export function f(): f32 { return g(1.); }
`,
      call: { fn: 'f', args: [] },
      want: 1,
      now: { compiler: [], editor: ['typescript 2322'] },
      wantByReading: 'TypeScript has no WGSL builtin: g(1.) is the builtin of 1, which is 1.',
    },
    resultT: {
      source: `"use typeshade";
export function g<T extends f32>(v: T): T { return abs(v); }
export function f(): f32 { return g(1.); }
`,
      call: { fn: 'f', args: [] },
      want: 1,
      now: { compiler: [], editor: ['typescript 2322'] },
      wantByReading: 'TypeScript has no WGSL builtin: g(1.) is the builtin of 1, which is 1.',
    },
    floorResultF32: {
      source: `"use typeshade";
export function g<T extends f32>(v: T): f32 { return floor(v); }
export function f(): f32 { return g(1.); }
`,
      call: { fn: 'f', args: [] },
      want: 1,
      now: { compiler: [], editor: ['typescript 2322'] },
      wantByReading: 'TypeScript has no WGSL builtin: g(1.) is the builtin of 1, which is 1.',
    },
    sqrtResultT: {
      source: `"use typeshade";
export function g<T extends f32>(v: T): T { return sqrt(v); }
export function f(): f32 { return g(1.); }
`,
      call: { fn: 'f', args: [] },
      want: 1,
      now: { compiler: [], editor: ['typescript 2322'] },
      wantByReading: 'TypeScript has no WGSL builtin: g(1.) is the builtin of 1, which is 1.',
    },
    mathAbs: {
      source: `"use typeshade";
export function g<T extends f32>(v: T): f32 { return Math.abs(v); }
export function f(): f32 { return g(1.); }
`,
      call: { fn: 'f', args: [] },
      want: 1,
      now: { compiler: [], editor: ['typescript 2322'] },
    },
    otherBuiltins: {
      source: `"use typeshade";
function a<T extends f32>(v: T): f32 { return sin(v); }
function b<T extends f32>(v: T): f32 { return sign(v); }
function c<T extends f32>(v: T): f32 { return fract(v); }
function d<T extends f32>(v: T): f32 { return exp(v); }
function e<T extends f32>(v: T): f32 { return Math.sin(v); }
export function f(): f32 { return a(0.) + b(1.) + c(0.5) + d(0.) + e(0.); }
`,
      call: { fn: 'f', args: [] },
      want: 2.5,
      now: { compiler: [], editor: ['typescript 2322'] },
      wantByReading: 'TypeScript has no WGSL builtin: the sum is 0 + 1 + 0.5 + 1 + 0.',
    },
  },
} satisfies IssueCase;
