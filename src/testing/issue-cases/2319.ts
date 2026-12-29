import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    layerPastI32: {
      source: `"use typeshade";
declare const shadowMap: texture_depth_2d_array;
declare const shadowSmp: sampler_comparison;
@fragment
export function fs(uv: location<0, vec2>): vec4 {
  const s = textureSampleCompareLevel(shadowMap, shadowSmp, uv, 3000000000, 0.5);
  return vec4(s);
}`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: ['typeshade TS8015'], editor: [] },
    },
    levelPastU32: {
      source: `"use typeshade";
declare const t: texture_2d<f32>;
@fragment
export function fs(uv: location<0, vec2>): vec4 {
  return textureLoad(t, vec2i(0, 0), 5000000000);
}`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: ['typeshade TS8015'], editor: [] },
    },
    layerPastU32: {
      source: `"use typeshade";
declare const shadowMap: texture_depth_2d_array;
declare const shadowSmp: sampler_comparison;
@fragment
export function fs(uv: location<0, vec2>): vec4 {
  const s = textureSampleCompareLevel(shadowMap, shadowSmp, uv, 5000000000, 0.5);
  return vec4(s);
}`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: ['typeshade TS8015'], editor: [] },
    },
  },
} satisfies IssueCase;
