import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    argumentGiven: {
      source: `"use typeshade";
function g<T extends f32 | vec2>(x: T): T {
  const k = (a: f32, b: vec3 = x * 2.): vec3 => b;
  const q = k(1., vec3(1.));
  return x;
}
export function f(): f32 { return g(1.); }
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: [], editor: ['typescript 2322', 'typescript 2362'] },
    },
    argumentLeftOut: {
      source: `"use typeshade";
function g<T extends f32 | vec2>(x: T): T {
  function k(a: f32, b: vec3 = x * 2.): f32 { return a + b.z; }
  return x * k(1.);
}
export function f(): f32 { return g(1.); }
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: ['typeshade TS8015'], editor: ['typescript 2322', 'typescript 2362'] },
    },
    rightDefaultLeftOut: {
      source: `"use typeshade";
function g<T extends f32 | vec2>(x: T): T {
  const k = (a: f32, b: T = x * 2.): T => b;
  return k(1.);
}
export function f(): f32 { return g(1.); }
`,
      call: { fn: 'f', args: [] },
      want: 2,
      now: { compiler: ['typeshade TS8015'], editor: ['typescript 2322', 'typescript 2362'] },
      wantByReading:
        'TypeScript has no arithmetic on a type parameter: the default of b is 1 * 2, which is 2.',
    },
  },
} satisfies IssueCase;
