import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function f(): f32 {
 let a = 1.; let a_cell = 50.;
 const o = { m(): void { a = a + 1.; } };
 o.m();
 return a + a_cell;
}
export function t(): f32 { return f(); }`,
      call: { fn: 't', args: [] },
      want: 52,
    },
    constBesideTwoCells: {
      source: `"use typeshade";
export function t(): f32 { let a = 1.; const a_cell = 50.; let a_cell_1 = 100.; const o = { m(): void { a = a + 1.; a_cell_1 += 1.; } }; o.m(); return a + a_cell + a_cell_1; }`,
      call: { fn: 't', args: [] },
      want: 153,
    },
    parameterNamedCell: {
      source: `"use typeshade";
export function t(a_cell: f32): f32 { let a = 1.; const o = { m(): void { a = a + 1.; } }; o.m(); return a + a_cell; }`,
      call: { fn: 't', args: [50] },
      want: 52,
    },
  },
} satisfies IssueCase;
