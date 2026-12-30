import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    lifted: {
      source: `"use typeshade";
type T0 = () => f32;
type T1 = (a: f32) => f32;
interface A { f: T0 }
interface B { f: T1 }
function ua(x: A): f32 { return x.f(); }
function ub(x: B): f32 { return x.f(2.); }
function one(): f32 { return 1.; }
function sq(a: f32): f32 { return a * a; }
export function f(): f32 {
  const g: T1 = sq;
  const r = g(ub({ f: (a) => a + ua({ f: one }) }));
  return r + ua({ f: () => 8. });
}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(f(), 0., 0., 1.);
}
`,
      call: { fn: 'f', args: [] },
      want: 17,
      now: { throws: "undefined is not an object (evaluating 'e.op')" },
    },
  },
} satisfies IssueCase;
