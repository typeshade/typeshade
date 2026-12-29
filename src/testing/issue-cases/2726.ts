import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    compoundIntoUntypedParameter: {
      source: `"use typeshade";
function g(a) { return u32(a); }
export function t(): u32 { let k = 5; k -= 8; return g(k); }
`,
      call: { fn: 't', args: [] },
      want: 4294967293,
      now: { value: [0] },
    },
    parameterDefault: {
      source: `"use typeshade";
function g(a = 5) { a -= 8; return u32(a); }
export function t(): u32 { return g(); }
`,
      call: { fn: 't', args: [] },
      want: 4294967293,
      now: { value: [0] },
    },
    genericIdentity: {
      source: `"use typeshade";
function id<T>(x: T) { return x; }
export function t(): u32 { let k = 5; k -= 8; return u32(id(k)); }
`,
      call: { fn: 't', args: [] },
      want: 4294967293,
      now: { value: [0] },
    },
    mapClosure: {
      source: `"use typeshade";
export function t(): u32 { let xs = [5, 6]; let ys = xs.map(() => -3); return u32(ys[0]); }
`,
      call: { fn: 't', args: [] },
      want: 4294967293,
      now: { value: [0] },
    },
    moduleConstantCopy: {
      source: `"use typeshade";
const M = 5;
let m = M;
export function t(): u32 { m -= 8; return u32(m); }
`,
      call: { fn: 't', args: [] },
      want: 4294967293,
      now: { value: [0] },
    },
    classField: {
      source: `"use typeshade";
class C { a: number; constructor() { this.a = 5; } }
export function t(): u32 { let c = new C(); c.a -= 8; return u32(c.a); }
`,
      call: { fn: 't', args: [] },
      want: 4294967293,
      now: { value: [0] },
    },
    aliasOfNumber: {
      source: `"use typeshade";
type N = number;
const M: N = 5;
export function t(): u32 { let j = M; j -= 8; return u32(j); }
`,
      call: { fn: 't', args: [] },
      want: 4294967293,
      now: { value: [0] },
    },
    mathConstant: {
      source: `"use typeshade";
export function t(): u32 { let j = Math.PI; j -= 8; return u32(j); }
`,
      call: { fn: 't', args: [] },
      want: 4294967292,
      now: { value: [0] },
    },
  },
} satisfies IssueCase;
