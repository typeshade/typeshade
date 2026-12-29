import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
interface P { a: f32; b: f32 }
let gx: array<P, 2> = [{ a: 1., b: 2. }, { a: 3., b: 4. }];
function sp(p: P): P { return p; }
function sx(): void { [gx[0], gx[1]] = [gx[1], gx[0]]; }
function wx(): void { gx[1].a = 9.; }
export function t(x: f32): f32 { gx = [{ a: 1., b: 2. }, { a: 3., b: 4. }]; const n = sp(gx[0]); sx(); wx(); return n.a; }`,
      call: { fn: 't', args: [0] },
      want: { refused: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
