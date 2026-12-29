import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    boolUniform: {
      source: `"use typeshade";
class P { on: bool; x: f32; }
declare const p: uniform<P>;
@fragment export function fs(): location<0, vec4> { return vec4(p.on ? p.x : 0.); }`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8051'], editor: ['typeshade TS8051'] },
    },
    mat2x2Uniform: {
      source: `"use typeshade";
class P { m: mat2x2<f32>; }
declare const p: uniform<P>;
@fragment export function fs(): location<0, vec4> { return vec4(p.m[0], p.m[1]); }`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8051'], editor: ['typeshade TS8051'] },
    },
    mat3x2Uniform: {
      source: `"use typeshade";
class P { m: mat3x2; }
declare const p: uniform<P>;
@fragment export function fs(): location<0, vec4> { return vec4(p.m[0], p.m[2]); }`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8051'], editor: ['typeshade TS8051'] },
    },
    mat4x2Uniform: {
      source: `"use typeshade";
class P { m: mat4x2; }
declare const p: uniform<P>;
@fragment export function fs(): location<0, vec4> { return vec4(p.m[0], p.m[3]); }`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8051'], editor: ['typeshade TS8051'] },
    },
  },
} satisfies IssueCase;
