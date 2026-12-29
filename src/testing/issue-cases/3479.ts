import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    field: {
      source: `"use typeshade";
class P { k: array<f32, 2> = [1., 2.]; }
export function f(x: f32): f32 {
  const p = new P();
  let t = 0.;
  let i = 0;
  for (const s = p.k; i < 2; i++) { t += s[0]; }
  return t;
}`,
      call: { fn: 'f', args: [0] },
      want: 2,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    fieldOfAModuleVariable: {
      source: `"use typeshade";
class P { k: array<f32, 2> = [1., 2.]; }
let gp: P;
export function f(x: f32): f32 {
  gp = new P();
  let t = 0.;
  let i = 0;
  for (const s = gp.k; i < 2; i++) { t += s[0]; }
  return t;
}`,
      call: { fn: 'f', args: [0] },
      want: 2,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    object: {
      source: `"use typeshade";
class P { k: array<f32, 2> = [1., 2.]; }
export function f(x: f32): f32 {
  const p = new P();
  let t = 0.;
  let i = 0;
  for (const s = p; i < 2; i++) { t += s.k[0]; }
  return t;
}`,
      call: { fn: 'f', args: [0] },
      want: 2,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    localList: {
      source: `"use typeshade";
export function f(x: f32): f32 {
  const ls = [1., 2.];
  let t = 0.;
  let i = 0;
  for (const s = ls; i < 2; i++) { t += s[0]; }
  return t;
}`,
      call: { fn: 'f', args: [0] },
      want: 2,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    noStep: {
      source: `"use typeshade";
class P { k: array<f32, 2> = [1., 2.]; }
export function f(x: f32): f32 {
  const p = new P();
  let t = 0.;
  let i = 0;
  for (const s = p.k; i < 2;) { t += s[0]; i++; }
  return t;
}`,
      call: { fn: 'f', args: [0] },
      want: 2,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
