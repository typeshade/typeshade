import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
declare const u: uniform<mat2<f64>>;
declare const s: storage<array<mat2<f64>>>;
export function k(): f64 { return u[0].x + s[0][0].x; }`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8015'], editor: [] },
    },
    structsOfTheAuthor: {
      source: `"use typeshade";
interface A { m: mat2<f64> }
interface B { m: mat2<f64> }
declare const u: uniform<A>;
declare const s: storage<array<B>>;
export function k(): f64 { return u.m[0].x + s[0].m[0].x; }`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8015'], editor: [] },
    },
    oneStructOfAVectorInBoth: {
      source: `"use typeshade";
interface A { m: vec2f64 }
declare const u: uniform<A>;
declare const s: storage<array<A>>;
export function k(): f64 { return u.m.x + s[0].m.x; }`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8015'], editor: [] },
    },
  },
} satisfies IssueCase;
