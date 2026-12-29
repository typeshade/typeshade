import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class Box<T> { v: T; constructor(v: T) { this.v = v; } g(): T { const x: T = this.v; return x; } }
export function t(): f32 { return new Box<f32>(1.).g(); }`,
      call: { fn: 't', args: [] },
      want: 1,
    },
    letReassigned: {
      source: `"use typeshade";
class Box<T> { v: T; constructor(v: T) { this.v = v; } g(): T { let x: T = this.v; x = this.v; return x; } }
export function t(): f32 { return new Box<f32>(1.).g(); }`,
      call: { fn: 't', args: [] },
      want: 1,
    },
    genericArrowLocal: {
      source: `"use typeshade";
class Box<T> { v: T; constructor(v: T) { this.v = v; } g(): T { const f = (y: T): T => y; return f(this.v); } }
export function t(): f32 { return new Box<f32>(1.).g(); }`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
