import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function t(x: f32): f32 {
  let v: f32 | undefined = x;
  let w: f32 | undefined = undefined;
  if (v !== undefined) { [v] = [w]; return v + 1.; }
  return 1.;
}
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(uv.x), 0., 0., 1.); }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 18048'] },
    },
  },
} satisfies IssueCase;
