import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
declare const k: uniform<f32>;
declare const out: storage<array<f32>, 'read_write'>;
export function edge(x: f32): bool {
  return x > 0.5;
}
@compute([64, 1, 1])
export function cs(lid: builtin<'local_invocation_id'>): void {
  if (edge(k)) {
    workgroupBarrier();
  }
  out[lid.x] = 1.;
}`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8052'], editor: ['typeshade TS8052'] },
    },
    overwrittenLocal: {
      source: `"use typeshade";
declare const k: uniform<f32>;
declare const t: texture_2d<f32>;
declare const s: sampler;
function gate(x: f32, y: f32): f32 {
  let acc = x * 2.;
  acc = y;
  return acc;
}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  if (gate(uv.x, k) > 0.5) { return textureSample(t, s, uv); }
  return vec4(0.);
}`,
      want: { refused: [] },
    },
    deadBranch: {
      source: `"use typeshade";
declare const k: uniform<f32>;
declare const t: texture_2d<f32>;
declare const s: sampler;
function gate(x: f32, y: f32): f32 {
  let acc = 0.;
  if (x > 0.5) { acc = 1.; }
  acc = y;
  return acc;
}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  if (gate(uv.x, k) > 0.5) { return textureSample(t, s, uv); }
  return vec4(0.);
}`,
      want: { refused: [] },
    },
  },
} satisfies IssueCase;
