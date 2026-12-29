import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    mathRandom: {
      source: `"use typeshade";
@fragment export function fs(): location<0, vec4> {
  const grain = Math.random();
  return vec4(grain, 0., 0., 1.);
}`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8019'], editor: ['typeshade TS8019'] },
    },
    mathRandomWithSeed: {
      source: `"use typeshade";
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(Math.random(uv), 0., 0., 1.);
}`,
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2554'] },
    },
    randomU32Seed: {
      source: `"use typeshade";
export function f(n: u32): f32 { return random(n); }`,
      call: { fn: 'f', args: [1] },
      want: { refused: ['typeshade TS8003'] },
    },
    drawnCondition: {
      source: `"use typeshade";
declare const t: texture_2d<f32>;
declare const s: sampler;
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  if (Math.random() > 0.5) { return textureSample(t, s, uv); }
  return vec4(0.);
}`,
      want: { refused: ['typeshade TS8052'] },
      now: { compiler: ['typeshade TS8019'], editor: ['typeshade TS8019'] },
    },
    drawnCoordinate: {
      source: `"use typeshade";
declare const t: texture_2d<f32>;
declare const s: sampler;
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return textureSample(t, s, vec2(Math.random(), uv.y));
}`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8019'], editor: ['typeshade TS8019'] },
    },
    drawWithNoEntry: {
      source: `"use typeshade";
export function f(): f32 { return Math.random(); }`,
      want: { refused: ['typeshade TS8054'] },
      now: { compiler: ['typeshade TS8019'], editor: ['typeshade TS8019'] },
    },
  },
} satisfies IssueCase;
