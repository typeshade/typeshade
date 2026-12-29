import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function h(x: f32): f32 {
  const k: i32 = 1;
  switch (k) {
    case 1: function g() { return 3000000000 | 0; } return f32(g());
    default: return 0.;
  }
}
`,
      want: { refused: ['typeshade TS8003'] },
    },
    defaultClause: {
      source: `"use typeshade";
export function h(x: f32): f32 {
  const k: i32 = 1;
  switch (k) {
    default: function g() { return 3000000000 | 0; } return f32(g());
  }
}
`,
      want: { refused: ['typeshade TS8003'] },
    },
    capturingFunction: {
      source: `"use typeshade";
export function h(x: f32): f32 {
  const k: i32 = 1;
  switch (k) {
    case 1: let c = x; function g(): f32 { c += 1.; return c; } return g() + c;
    default: return 0.;
  }
}
`,
      call: { fn: 'h', args: [5] },
      want: 12,
    },
    declaredInAnotherClause: {
      source: `"use typeshade";
function g(): f32 { return 1.; }
export function h(x: f32): f32 {
  const k: i32 = 1;
  switch (k) {
    case 0: function g(): f32 { return 7.; } return 0.;
    case 1: return g();
    default: return 0.;
  }
}
`,
      call: { fn: 'h', args: [5] },
      want: 7,
    },
  },
} satisfies IssueCase;
