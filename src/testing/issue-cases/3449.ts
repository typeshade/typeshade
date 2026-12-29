import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class P { v: f32 = 1.; }
let gl: array<P, 2>;
function change(): void { gl[0].v = 7.; }
export function f(x: f32): f32 {
  gl = [new P(), new P()];
  const s = gl.map((p) => p);
  change();
  return s[0].v;
}`,
      call: { fn: 'f', args: [0] },
      want: { refused: ['typeshade TS8099'] },
      now: { value: [1] },
    },
    blockBody: {
      source: `"use typeshade";
class P { v: f32 = 1.; }
let gl: array<P, 2>;
function change(): void { gl[0].v = 7.; }
export function f(x: f32): f32 {
  gl = [new P(), new P()];
  const s = gl.map((p) => { return p; });
  change();
  return s[0].v;
}`,
      call: { fn: 'f', args: [0] },
      want: { refused: ['typeshade TS8099'] },
      now: { value: [1] },
    },
    throughASecondName: {
      source: `"use typeshade";
class P { v: f32 = 1.; }
let gl: array<P, 2>;
function change(): void { gl[0].v = 7.; }
export function f(x: f32): f32 {
  gl = [new P(), new P()];
  const g = gl;
  const s = g.map((p) => p);
  change();
  return s[0].v;
}`,
      call: { fn: 'f', args: [0] },
      want: { refused: ['typeshade TS8099'] },
      now: { value: [1] },
    },
  },
} satisfies IssueCase;
