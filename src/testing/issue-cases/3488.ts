import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
interface P { a: f32 }
class T { static s: P = { a: 1. }; static xs: array<P, 2> = [{ a: 1. }, { a: 3. }]; static put(): void { this.xs[0] = { a: 7. }; } }
class U extends T { static u: f32 = 1.; }
namespace N { export class U { v: f32 = 1.; } }
export function t(x: f32): f32 { const q = T.xs[0]; U.put(); return q.a; }`,
      call: { fn: 't', args: [0] },
      want: 1,
      now: { value: [7] },
    },
  },
} satisfies IssueCase;
