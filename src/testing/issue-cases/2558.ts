import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function g(a: f32 | undefined): f32 {
  const o = { m(): f32 { return a ?? 9.; } };
  return o.m();
}
function f(): f32 { return g(4.) + g(undefined); }
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> { return vec4(f(), 0., 0., 1.); }`,
      call: { fn: 'f', args: [] },
      want: 13,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    narrowedCapture: {
      source: `"use typeshade";
function g(a: f32 | undefined): f32 {
  if (a !== undefined) {
    const o = { m(): f32 { return a; } };
    return o.m();
  }
  return 9.;
}
function f(): f32 { return g(4.) + g(undefined); }
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> { return vec4(f(), 0., 0., 1.); }`,
      call: { fn: 'f', args: [] },
      want: 13,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
