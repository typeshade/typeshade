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
    elementAsArgument: {
      source: `"use typeshade";
interface P { a: f32 }
let gs: array<P, 2> = [{ a: 1. }, { a: 3. }];
function w(): f32 { gs[0].a = 9.; return 0.; }
function rd(p: P, v: f32): f32 { return p.a + v; }
export function f(x: f32): f32 {
  gs = [{ a: 1. }, { a: 3. }];
  return rd(gs.map((p) => p)[0], w());
}
`,
      call: { fn: 'f', args: [1] },
      want: { refused: ['typeshade TS8099'] },
      now: { value: [1] },
    },
    listAsArgument: {
      source: `"use typeshade";
interface P { a: f32 }
let gs: array<P, 2> = [{ a: 1. }, { a: 3. }];
function w(): f32 { gs[0].a = 9.; return 0.; }
function rd(p: array<P, 2>, v: f32): f32 { return p[0].a + v; }
export function f(x: f32): f32 {
  gs = [{ a: 1. }, { a: 3. }];
  return rd(gs.map((p) => p), w());
}
`,
      call: { fn: 'f', args: [1] },
      want: { refused: ['typeshade TS8099'] },
      now: { value: [1] },
    },
  },
} satisfies IssueCase;
