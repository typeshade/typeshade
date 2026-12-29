import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
interface P { a: f32; b: f32 }
let gx: array<P, 2> = [{ a: 1., b: 2. }, { a: 3., b: 4. }];
function swap(): void { [gx[0], gx[1]] = [gx[1], gx[0]]; }
function w1(): void { gx[1].a = 90.; }
function read(p: P): f32 { swap(); w1(); return p.a; }
export function t(x: f32): f32 { gx = [{ a: 1., b: 2. }, { a: 3., b: 4. }]; return read(gx[0]); }`,
      call: { fn: 't', args: [0] },
      want: 90,
      now: { value: [1] },
    },
  },
} satisfies IssueCase;
